const mongoose = require("mongoose");
const Disruption = require("../models/disruption.js");
const Trip = require("../models/trip.js");
const Preference = require("../models/preference.js");
const Itinerary = require("../models/itinerary.js");
const Listing = require("../models/listing.js");
const { performance } = require("node:perf_hooks");

const getOrDiscoverDestinationPOIs =
    require("../utils/destinationPOIService.js");

const resolveIndianDestination =
    require("../utils/destinationService.js");

const generateItinerary =
    require("../utils/itineraryGenerator.js");


// =====================================================
// HELPER FUNCTIONS
// =====================================================

const normalizeName = (name) => {
    return String(name || "").trim().toLowerCase();
};


// Resolve and persist coordinates for older trips.
const getVerifiedTripLocation = async (trip) => {
    const location = trip.destinationLocation;

    if (
        location &&
        Number.isFinite(location.latitude) &&
        Number.isFinite(location.longitude) &&
        location.latitude >= -90 &&
        location.latitude <= 90 &&
        location.longitude >= -180 &&
        location.longitude <= 180
    ) {
        return {
            latitude: location.latitude,
            longitude: location.longitude
        };
    }

    const resolved = await resolveIndianDestination(
        trip.destination
    );

    if (!resolved) {
        throw new Error(
            `Unable to resolve verified coordinates for ${trip.destination}`
        );
    }

    trip.destination = resolved.name;

    trip.destinationLocation = {
        latitude: resolved.latitude,
        longitude: resolved.longitude
    };

    await trip.save();

    return {
        latitude: resolved.latitude,
        longitude: resolved.longitude
    };
};


// Shuffle POIs to generate alternative itinerary plans.
const shufflePOIs = (pois) => {
    const shuffled = [...pois];

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffled[i], shuffled[j]] = [
            shuffled[j],
            shuffled[i]
        ];
    }

    return shuffled;
};


// Calculate the must-visit report using the final itinerary.
const calculateMustVisitReport = (preference, allPOIs, days) => {
    const report = {
        included: [],
        unavailable: [],
        unplanned: []
    };

    const requestedPlaces = [
        ...new Set(
            (preference.mustVisitPlaces || [])
                .map(normalizeName)
                .filter(Boolean)
        )
    ];

    const scheduledPOIIds = new Set();

    days.forEach(day => {
        day.activities.forEach(activity => {
            if (activity.poiId) {
                scheduledPOIIds.add(
                    activity.poiId.toString()
                );
            }
        });
    });

    for (const requestedName of requestedPlaces) {
        const matchingPOI = allPOIs.find(
            poi => normalizeName(poi.name) === requestedName
        );

        if (!matchingPOI) {
            report.unavailable.push(requestedName);
            continue;
        }

        if (scheduledPOIIds.has(matchingPOI._id.toString())) {
            report.included.push(matchingPOI.name);
        } else {
            report.unplanned.push({
                name: matchingPOI.name,
                reason: "Could not be scheduled"
            });
        }
    }

    return report;
};


// Convert generator output into database activities.
const convertGeneratedActivities = (generated, availablePOIs) => {
    return generated.map(item => {
        const poi = availablePOIs.find(
            p => normalizeName(p.name) === normalizeName(item.poi)
        );

        if (!poi) {
            throw new Error(`Unable to find generated POI: ${item.poi}`);
        }

        const hasValidPositiveCost =
            poi.entryCost !== null &&
            poi.entryCost !== undefined &&
            Number.isFinite(Number(poi.entryCost)) &&
            Number(poi.entryCost) > 0;

        // A manually curated positive price is treated as paid,
        // including legacy records without costStatus.
        const isVerifiedFree = poi.costStatus === "free";

        const isPaid =
            poi.costStatus === "paid" ||
            (poi.source === "manual" && hasValidPositiveCost);

        const costStatus = isVerifiedFree
            ? "free"
            : isPaid
                ? "paid"
                : "unknown";

        if (costStatus === "paid" && !hasValidPositiveCost) {
            throw new Error(`Invalid paid entry cost for POI: ${poi.name}`);
        }

        const estimatedCost =
            costStatus === "free"
                ? 0
                : costStatus === "paid"
                    ? Number(poi.entryCost)
                    : null;

        return {
            poiId: poi._id,
            startTime: item.startTime,
            endTime: item.endTime,
            travelTime: item.travelTime,
            estimatedCost,
            costStatus
        };
    });
};


// =====================================================
// GENERATE ITINERARY
// =====================================================

// =====================================================
// GENERATE ITINERARY
// =====================================================

const itineraryGenerator = async (req, res) => {
    try {
        const trip = await Trip.findOne({
            _id: req.params.tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        // Hotel is optional.
        let hotel = null;

        if (trip.hotelId) {
            hotel = await Listing.findById(trip.hotelId);

            if (!hotel) {
                return res.status(404).json({
                    message: "Hotel not found"
                });
            }
        }

        // Calculate trip duration.
        const checkIn = new Date(trip.startDate);
        const checkOut = new Date(trip.endDate);

        if (
            !Number.isFinite(checkIn.getTime()) ||
            !Number.isFinite(checkOut.getTime()) ||
            checkOut <= checkIn
        ) {
            return res.status(400).json({
                message: "Invalid trip dates"
            });
        }

        const nights = Math.ceil(
            (checkOut - checkIn) / (1000 * 60 * 60 * 24)
        );

        const totalDays = nights;

        // Calculate activity budget after hotel cost.
        const totalBudget = Number(trip.totalBudget);
        const hotelPrice = hotel ? Number(hotel.price) : 0;

        if (
            !Number.isFinite(totalBudget) ||
            totalBudget < 0 ||
            !Number.isFinite(hotelPrice) ||
            hotelPrice < 0
        ) {
            return res.status(400).json({
                message: "Invalid trip budget or hotel price"
            });
        }

        const hotelCost = nights * hotelPrice;
        const remainingBudget = totalBudget - hotelCost;

        if (remainingBudget < 0) {
            return res.status(400).json({
                message: "Hotel cost exceeds the total trip budget"
            });
        }

        // Fetch user preferences.
        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        // Fetch POIs using verified destination coordinates.
        const destinationLocation =
            await getVerifiedTripLocation(trip);

        const allPOIs = await getOrDiscoverDestinationPOIs(
            trip.destination,
            destinationLocation
        );

        let remainingPOIs = [...allPOIs];
        let dailyRemainingBudget = remainingBudget;

        const startTime = 10 * 60;
        const endTime = 20 * 60;

        const allDays = [];

        // =============================================
        // PERFORMANCE MEASUREMENT
        // =============================================

        const generationStartTime = performance.now();

        let totalGenerationTime = 0;

        // Generate each day.
        for (let day = 0; day < totalDays; day++) {
            console.log(`Generating Day ${day + 1}`);

            const dayStartTime = performance.now();

            const generated = await generateItinerary(
                preference,
                remainingPOIs,
                hotel,
                startTime,
                endTime,
                dailyRemainingBudget,
                allPOIs
            );

            const dayGenerationTime =
                performance.now() - dayStartTime;

            totalGenerationTime += dayGenerationTime;

            console.log(
                `Day ${day + 1} Generation Time: ${dayGenerationTime.toFixed(2)} ms`
            );

            const activities = convertGeneratedActivities(
                generated,
                remainingPOIs
            );

            allDays.push(activities);

            // Calculate the day's activity cost.
            const dayCost = activities.reduce(
                (total, activity) => {
                    return total + Number(activity.estimatedCost ?? 0);
                },
                0
            );

            dailyRemainingBudget -= dayCost;

            // Remove POIs already scheduled on this trip.
            const visitedPOIIds = new Set(
                activities.map(activity =>
                    activity.poiId.toString()
                )
            );

            remainingPOIs = remainingPOIs.filter(
                poi => !visitedPOIIds.has(poi._id.toString())
            );
        }

        const totalElapsedTime =
            performance.now() - generationStartTime;

        // =============================================
        // PERFORMANCE RESULTS
        // =============================================

        console.log("\n--- ITINERARY PERFORMANCE ---");
        console.log("Destination:", trip.destination);
        console.log("Days Generated:", totalDays);

        console.log(
            "Total Activities:",
            allDays.reduce(
                (total, day) => total + day.length,
                0
            )
        );

        console.log(
            "Total Day Generation Time:",
            totalGenerationTime.toFixed(2),
            "ms"
        );

        console.log(
            "Total Loop Execution Time:",
            totalElapsedTime.toFixed(2),
            "ms"
        );

        // Prepare database days.
        const days = allDays.map((activities, index) => {
            const date = new Date(trip.startDate);
            date.setDate(date.getDate() + index);

            const dailyCost = activities.reduce(
                (total, activity) =>
                    total + Number(activity.estimatedCost ?? 0),
                0
            );

            return {
                date,
                activities,
                dailyCost
            };
        });

        // Calculate total activity cost.
        const totalCost = days.reduce(
            (total, day) => total + day.dailyCost,
            0
        );

        // Calculate the final must-visit report.
        const mustVisitReport = calculateMustVisitReport(
            preference,
            allPOIs,
            days
        );

        // Save or update the itinerary.
        let itinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (itinerary) {
            itinerary.days = days;
            itinerary.totalCost = totalCost;
            itinerary.mustVisitReport = mustVisitReport;
            itinerary.isSaved = false;
            itinerary.savedAt = null;

            await itinerary.save();
        } else {
            itinerary = new Itinerary({
                tripId: trip._id,
                days,
                totalCost,
                mustVisitReport
            });

            await itinerary.save();
        }

        return res.status(201).json({
            message: "Itinerary generated successfully",
            itinerary
        });

    } catch (err) {
        console.error("Itinerary Generation Error:", err);

        return res.status(500).json({
            message: "Unable to generate itinerary"
        });
    }
};


// =====================================================
// GET ITINERARY
// =====================================================

const getItinerary = async (req, res) => {
    try {
        const trip = await Trip.findOne({
            _id: req.params.tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        const itinerary = await Itinerary.findOne({
            tripId: trip._id
        }).populate("days.activities.poiId");

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        return res.json({
            itinerary
        });

    } catch (err) {
        console.error("Fetch Itinerary Error:", err);

        return res.status(500).json({
            message: "Unable to fetch itinerary"
        });
    }
};


// =====================================================
// SAVE ITINERARY
// =====================================================

const saveItinerary = async (req, res) => {
    try {
        const { tripId } = req.params;

        // Validate trip ID.
        if (!mongoose.isValidObjectId(tripId)) {
            return res.status(400).json({
                message: "Invalid trip ID"
            });
        }

        // Verify trip ownership.
        const trip = await Trip.findOne({
            _id: tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        // Find the existing itinerary.
        const itinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (!itinerary) {
            return res.status(404).json({
                message: "Generate an itinerary before saving it"
            });
        }

        // Avoid changing the original saved timestamp.
        if (itinerary.isSaved) {
            return res.json({
                success: true,
                message: "Itinerary is already saved",
                itinerary
            });
        }

        // Mark itinerary as saved.
        itinerary.isSaved = true;
        itinerary.savedAt = new Date();

        await itinerary.save();

        return res.json({
            success: true,
            message: "Itinerary saved successfully",
            itinerary
        });

    } catch (err) {
        console.error("Save Itinerary Error:", err);

        return res.status(500).json({
            message: "Unable to save itinerary"
        });
    }
};


// =====================================================
// DELETE ACTIVITY
// =====================================================

const deleteItinerary = async (req, res) => {
    try {
        const trip = await Trip.findOne({
            _id: req.params.tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        const itinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        const poiId = req.params.poiId;
        let activityFound = false;

        itinerary.days.forEach(day => {
            const originalLength = day.activities.length;

            day.activities = day.activities.filter(
                activity => activity.poiId.toString() !== poiId
            );

            if (day.activities.length !== originalLength) {
                activityFound = true;
            }

            day.dailyCost = day.activities.reduce(
                (total, activity) =>
                    total + Number(activity.estimatedCost ?? 0),
                0
            );
        });

        if (!activityFound) {
            return res.status(404).json({
                message: "Activity not found"
            });
        }

        // Recalculate total cost.
        itinerary.totalCost = itinerary.days.reduce(
            (total, day) => total + day.dailyCost,
            0
        );

        // Fetch geographically validated POIs for must-visit report.
        const destinationLocation =
            await getVerifiedTripLocation(trip);

        const allPOIs = await getOrDiscoverDestinationPOIs(
            trip.destination,
            destinationLocation
        );

        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (preference) {
            itinerary.mustVisitReport = calculateMustVisitReport(
                preference,
                allPOIs,
                itinerary.days
            );
        }

        itinerary.isSaved = false;
        itinerary.savedAt = null;

        await itinerary.save();

        return res.json({
            message: "Activity removed successfully",
            itinerary
        });

    } catch (err) {
        console.error("Delete Activity Error:", err);

        return res.status(500).json({
            message: "Unable to remove activity"
        });
    }
};


// =====================================================
// REGENERATE DAY
// =====================================================

const regenerateDay = async (req, res) => {
    try {
        const {
            tripId,
            dayIndex
        } = req.params;

        const index = Number(dayIndex);

        if (
            !Number.isInteger(index) ||
            index < 0
        ) {
            return res.status(400).json({
                message: "Invalid day index"
            });
        }

        const trip = await Trip.findOne({
            _id: tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        const itinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        if (index >= itinerary.days.length) {
            return res.status(404).json({
                message: "Day not found"
            });
        }

        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        // Hotel is optional during day regeneration.
        let hotel = null;

        if (trip.hotelId) {
            hotel = await Listing.findById(trip.hotelId);

            if (!hotel) {
                return res.status(404).json({
                    message: "Hotel not found"
                });
            }
        }

        // Fetch POIs using verified destination coordinates.
        const destinationLocation =
            await getVerifiedTripLocation(trip);

        const allPOIs = await getOrDiscoverDestinationPOIs(
            trip.destination,
            destinationLocation
        );

        // Collect POIs used on other days.
        const usedPOIIds = new Set();

        itinerary.days.forEach((day, currentIndex) => {
            if (currentIndex === index) {
                return;
            }

            day.activities.forEach(activity => {
                if (activity.poiId) {
                    usedPOIIds.add(activity.poiId.toString());
                }
            });
        });

        // Collect POIs already used on the selected day.
        const currentDayPOIIds = new Set();

        itinerary.days[index].activities.forEach(activity => {
            if (activity.poiId) {
                currentDayPOIIds.add(activity.poiId.toString());
            }
        });

        // Keep requested must-visit places eligible.
        const mustVisitNames = new Set(
            (preference.mustVisitPlaces || [])
                .map(normalizeName)
                .filter(Boolean)
        );

        // Exclude activities from the selected day,
        // except requested must-visit places.
        const availablePOIs = allPOIs.filter(poi => {
            const poiId = poi._id.toString();

            const isUsedOnOtherDay = usedPOIIds.has(poiId);
            const isUsedOnCurrentDay = currentDayPOIIds.has(poiId);

            const isMustVisit = mustVisitNames.has(
                normalizeName(poi.name)
            );

            return (
                !isUsedOnOtherDay &&
                (!isUsedOnCurrentDay || isMustVisit)
            );
        });

        if (availablePOIs.length === 0) {
            return res.status(400).json({
                message: "No alternative attractions are available for this day"
            });
        }

        // Shuffle the available POIs to create an alternative plan.
        const shuffledPOIs = shufflePOIs(availablePOIs);

        // Calculate available activity budget.
        const nights = Math.ceil(
            (
                new Date(trip.endDate) -
                new Date(trip.startDate)
            ) / (1000 * 60 * 60 * 24)
        );

        const hotelCost = hotel
            ? nights * Number(hotel.price)
            : 0;

        const activityBudget = Number(trip.totalBudget) - hotelCost;

        if (!Number.isFinite(activityBudget) || activityBudget < 0) {
            return res.status(400).json({
                message: "Invalid or insufficient activity budget"
            });
        }

        // Account for activities on all other days.
        const otherDaysCost = itinerary.days.reduce(
            (total, day, currentIndex) => {
                if (currentIndex === index) {
                    return total;
                }

                return total + Number(day.dailyCost || 0);
            },
            0
        );

        const dayBudget = activityBudget - otherDaysCost;

        if (dayBudget < 0) {
            return res.status(400).json({
                message: "Insufficient remaining budget"
            });
        }

        // Generate a new plan.
        const generated = await generateItinerary(
            preference,
            shuffledPOIs,
            hotel,
            10 * 60,
            20 * 60,
            dayBudget,
            allPOIs
        );

        const activities = convertGeneratedActivities(
            generated,
            shuffledPOIs
        );

        const dailyCost = activities.reduce(
            (total, activity) =>
                total + Number(activity.estimatedCost ?? 0),
            0
        );

        // Replace only the selected day.
        itinerary.days[index].activities = activities;
        itinerary.days[index].dailyCost = dailyCost;

        // Recalculate total itinerary cost.
        itinerary.totalCost = itinerary.days.reduce(
            (total, day) => total + day.dailyCost,
            0
        );

        // Recalculate must-visit report.
        itinerary.mustVisitReport = calculateMustVisitReport(
            preference,
            allPOIs,
            itinerary.days
        );

        itinerary.isSaved = false;
        itinerary.savedAt = null;

        await itinerary.save();

        return res.json({
            message: "Day regenerated successfully",
            itinerary
        });

    } catch (err) {
        console.error("Regenerate Day Error:", err);

        return res.status(500).json({
            message: "Unable to regenerate day"
        });
    }
};


// =====================================================
// ADAPTIVE ITINERARY RE-PLANNING
// =====================================================

const replanItinerary = async (req, res) => {
    try {
        const { tripId } = req.params;

        const replanStartTime = performance.now();

        // 1. Verify trip ownership.
        const trip = await Trip.findOne({
            _id: tripId,
            userId: req.user._id
        });

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        // 2. Fetch the existing itinerary.
        const itinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        // Capture version for concurrency protection.
        const originalVersion = itinerary.__v;

        // 3. Find active weather/traffic disruptions.
        const activeDisruptions = await Disruption.find({
            tripId: trip._id,
            type: { $in: ["weather", "traffic"] },
            severity: { $in: ["medium", "high"] },
            affectedPOI: { $ne: null },
            $or: [
                { status: "active" },
                { status: { $exists: false } }
            ]
        });

        if (activeDisruptions.length === 0) {
            return res.status(400).json({
                message: "There are no active disruptions requiring re-planning"
            });
        }

        // 4. Match disruptions with scheduled activities.
        const scheduledPOIIds = new Set();

        itinerary.days.forEach(day => {
            day.activities.forEach(activity => {
                if (activity.poiId) {
                    scheduledPOIIds.add(activity.poiId.toString());
                }
            });
        });

        const matchedDisruptions = activeDisruptions.filter(disruption =>
            scheduledPOIIds.has(disruption.affectedPOI.toString())
        );

        if (matchedDisruptions.length === 0) {
            return res.status(400).json({
                message: "Active disruptions do not match any scheduled activities"
            });
        }

        const disruptedPOIIds = new Set(
            matchedDisruptions.map(disruption =>
                disruption.affectedPOI.toString()
            )
        );

        // Identify only the affected days.
        const affectedDayIndexes = [];

        itinerary.days.forEach((day, dayIndex) => {
            const hasDisruptedActivity = day.activities.some(activity =>
                disruptedPOIIds.has(activity.poiId.toString())
            );

            if (hasDisruptedActivity) {
                affectedDayIndexes.push(dayIndex);
            }
        });

        // 5. Fetch user preferences.
        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        // 6. Fetch geographically validated POIs.
        const destinationLocation =
            await getVerifiedTripLocation(trip);

        const allPOIs = await getOrDiscoverDestinationPOIs(
            trip.destination,
            destinationLocation
        );

        // 7. Load selected hotel if one exists.
        let hotel = null;

        if (trip.hotelId) {
            hotel = await Listing.findById(trip.hotelId);

            if (!hotel) {
                return res.status(404).json({
                    message: "Selected hotel not found"
                });
            }
        }

        // 8. Calculate available activity budget.
        const checkIn = new Date(trip.startDate);
        const checkOut = new Date(trip.endDate);

        if (
            !Number.isFinite(checkIn.getTime()) ||
            !Number.isFinite(checkOut.getTime()) ||
            checkOut <= checkIn
        ) {
            return res.status(400).json({
                message: "Invalid trip dates"
            });
        }

        const nights = Math.ceil(
            (checkOut - checkIn) / (1000 * 60 * 60 * 24)
        );

        const totalBudget = Number(trip.totalBudget);
        const hotelPrice = hotel ? Number(hotel.price) : 0;

        if (
            !Number.isFinite(totalBudget) ||
            totalBudget < 0 ||
            !Number.isFinite(hotelPrice) ||
            hotelPrice < 0
        ) {
            return res.status(400).json({
                message: "Invalid trip budget or hotel price"
            });
        }

        const hotelCost = nights * hotelPrice;
        const activityBudget = totalBudget - hotelCost;

        if (activityBudget < 0) {
            return res.status(400).json({
                message: "Insufficient budget after hotel expenses"
            });
        }

        // 9. Preserve activities on unaffected days.
        const usedPOIIds = new Set();

        itinerary.days.forEach((day, dayIndex) => {
            if (affectedDayIndexes.includes(dayIndex)) {
                return;
            }

            day.activities.forEach(activity => {
                usedPOIIds.add(activity.poiId.toString());
            });
        });

        // Never schedule a disrupted POI again.
        disruptedPOIIds.forEach(id => usedPOIIds.add(id));

        // Calculate the cost of unaffected days.
        const unaffectedCost = itinerary.days.reduce(
            (total, day, dayIndex) => {
                if (affectedDayIndexes.includes(dayIndex)) {
                    return total;
                }

                return total + day.activities.reduce(
                    (dayTotal, activity) =>
                        dayTotal + Number(activity.estimatedCost || 0),
                    0
                );
            },
            0
        );

        let remainingBudget = activityBudget - unaffectedCost;

        if (remainingBudget < 0) {
            return res.status(400).json({
                message: "Existing activities exceed the available activity budget"
            });
        }

        // 10. Regenerate only affected days.
        const replannedDays = [];

        for (
            let position = 0;
            position < affectedDayIndexes.length;
            position++
        ) {
            const dayIndex = affectedDayIndexes[position];

            const remainingDays =
                affectedDayIndexes.length - position;

            const dayBudget = remainingBudget / remainingDays;

            const availablePOIs = allPOIs.filter(poi =>
                !usedPOIIds.has(poi._id.toString())
            );

            if (availablePOIs.length === 0) {
                itinerary.days[dayIndex].activities = [];
                itinerary.days[dayIndex].dailyCost = 0;

                replannedDays.push(dayIndex + 1);
                continue;
            }

            const generated = await generateItinerary(
                preference,
                availablePOIs,
                hotel,
                10 * 60,
                20 * 60,
                dayBudget,
                allPOIs
            );

            const activities = convertGeneratedActivities(
                generated,
                availablePOIs
            );

            const dailyCost = activities.reduce(
                (total, activity) =>
                    total + Number(activity.estimatedCost || 0),
                0
            );

            if (dailyCost > dayBudget + 0.01) {
                throw new Error(
                    `Generated activities exceed the budget for day ${dayIndex + 1}`
                );
            }

            // Replace only this affected day.
            itinerary.days[dayIndex].activities = activities;
            itinerary.days[dayIndex].dailyCost = dailyCost;

            // Avoid duplicate POIs on subsequent affected days.
            activities.forEach(activity => {
                usedPOIIds.add(activity.poiId.toString());
            });

            remainingBudget -= dailyCost;

            replannedDays.push(dayIndex + 1);
        }

        // 11. Recalculate total activity cost.
        itinerary.totalCost = itinerary.days.reduce(
            (total, day) =>
                total + Number(day.dailyCost || 0),
            0
        );

        if (itinerary.totalCost > activityBudget + 0.01) {
            return res.status(400).json({
                message: "Re-planned itinerary exceeds the available activity budget"
            });
        }

        // 12. Recalculate the must-visit report.
        itinerary.mustVisitReport = calculateMustVisitReport(
            preference,
            allPOIs,
            itinerary.days
        );

        // 13. Atomically save itinerary and resolve disruptions.
        const session = await mongoose.startSession();

        try {
            await session.withTransaction(async () => {
                const itineraryUpdate = await Itinerary.updateOne(
                    {
                        _id: itinerary._id,
                        __v: originalVersion
                    },
                    {
                        $set: {
                            days: itinerary.days,
                            totalCost: itinerary.totalCost,
                            mustVisitReport: itinerary.mustVisitReport,
                            isSaved: false,
                            savedAt: null
                        },
                        $inc: {
                            __v: 1
                        }
                    },
                    {
                        session,
                        runValidators: true
                    }
                );

                if (itineraryUpdate.matchedCount !== 1) {
                    const error = new Error(
                        "Itinerary was modified by another request. Please refresh and try again."
                    );

                    error.statusCode = 409;
                    throw error;
                }

                // Resolve only disruptions handled by this re-planning.
                const resolvedAt = new Date();

                const disruptionUpdate = await Disruption.updateMany(
                    {
                        _id: {
                            $in: matchedDisruptions.map(item => item._id)
                        },
                        $or: [
                            { status: "active" },
                            { status: { $exists: false } }
                        ]
                    },
                    {
                        $set: {
                            status: "resolved",
                            resolvedAt
                        }
                    },
                    { session }
                );

                if (
                    disruptionUpdate.modifiedCount !== matchedDisruptions.length
                ) {
                    const error = new Error(
                        "Some disruptions were already modified. Please refresh and try again."
                    );

                    error.statusCode = 409;
                    throw error;
                }
            });

        } finally {
            await session.endSession();
        }

        // 14. Return the committed itinerary.
        const updatedItinerary = await Itinerary.findById(
            itinerary._id
        );

        const replanEndTime = performance.now();

        console.log("\n--- ADAPTIVE REPLANNING PERFORMANCE ---");
        console.log(`Destination: ${trip.destination}`);
        console.log(`Affected Days Replanned: ${replannedDays.length}`);
        console.log(`Total Replanning Time: ${(replanEndTime - replanStartTime).toFixed(2)} ms`);
        console.log("----------------------------------------\n");

        return res.json({
            success: true,
            message: "Itinerary adaptively re-planned successfully",
            replannedDays,
            totalCost: updatedItinerary.totalCost,
            remainingActivityBudget: Math.max(
                0,
                activityBudget - updatedItinerary.totalCost
            ),
            mustVisitReport: updatedItinerary.mustVisitReport,
            itinerary: updatedItinerary
        });

    } catch (err) {
        console.error("Adaptive Re-planning Error:", err);

        return res.status(err.statusCode || 500).json({
            message: err.statusCode
                ? err.message
                : "Unable to re-plan itinerary"
        });
    }
};


// =====================================================
// EXPORTS
// =====================================================

module.exports = {
    itineraryGenerator,
    getItinerary,
    saveItinerary,
    deleteItinerary,
    regenerateDay,
    replanItinerary
};