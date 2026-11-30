
const mongoose = require("mongoose");
const Trip = require("../models/trip.js");
const Preference = require("../models/preference.js");
const POI = require("../models/poi.js");
const Itinerary = require("../models/itinerary.js");
const Listing = require("../models/listing.js");
const Disruption = require("../models/disruption.js");
const generateItinerary = require("../utils/itineraryGenerator.js");


// =====================================================
// HELPER FUNCTIONS
// =====================================================

// Escape special characters before using a destination in a regex.
const escapeRegex = (value) => {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};


// Normalize names for case-insensitive comparison.
const normalizeName = (name) => {
    return String(name || "").trim().toLowerCase();
};


// Fetch POIs belonging only to the requested destination.
const getDestinationPOIs = async (destination) => {
    const normalizedDestination = String(destination || "").trim();

    if (!normalizedDestination) {
        return [];
    }

    return POI.find({
        destination: {
            $regex: `^${escapeRegex(normalizedDestination)}$`,
            $options: "i"
        }
    });
};


// Create an empty must-visit report.
const createMustVisitReport = () => ({
    included: new Set(),
    unavailable: new Set(),
    unplanned: new Map()
});


// Merge reports generated for individual days.
const mergeMustVisitReport = (combined, report = {}) => {

    (report.included || []).forEach(name => {
        const key = normalizeName(name);

        combined.included.add(key);
        combined.unavailable.delete(key);
        combined.unplanned.delete(key);
    });

    (report.unplanned || []).forEach(item => {
        const key = normalizeName(item.name);

        if (
            !combined.included.has(key) &&
            !combined.unavailable.has(key)
        ) {
            combined.unplanned.set(key, item);
        }
    });

    (report.unavailable || []).forEach(name => {
        const key = normalizeName(name);

        if (
            !combined.included.has(key) &&
            !combined.unplanned.has(key)
        ) {
            combined.unavailable.add(key);
        }
    });
};


// Format the consolidated report.
const formatMustVisitReport = (report) => ({
    included: [...report.included],
    unavailable: [...report.unavailable],
    unplanned: [...report.unplanned.values()]
});


// Recalculate the must-visit report using the complete itinerary.
const buildMustVisitReport = (
    preference,
    allPOIs,
    itinerary,
    previousReport = {}
) => {

    const requestedPlaces = preference.mustVisitPlaces || [];

    const scheduledPOIIds = new Set();

    itinerary.days.forEach(day => {
        day.activities.forEach(activity => {
            scheduledPOIIds.add(
                activity.poiId.toString()
            );
        });
    });

    const previousUnplanned = new Map();

    (previousReport.unplanned || []).forEach(item => {
        previousUnplanned.set(
            normalizeName(item.name),
            item.reason
        );
    });

    const report = {
        included: [],
        unavailable: [],
        unplanned: []
    };

    requestedPlaces.forEach(place => {

        const normalizedPlace = normalizeName(place);

        const matchingPOI = allPOIs.find(
            poi => normalizeName(poi.name) === normalizedPlace
        );

        // Requested place does not exist in the destination database.
        if (!matchingPOI) {
            report.unavailable.push(place);
            return;
        }

        // Requested place is already scheduled.
        if (scheduledPOIIds.has(matchingPOI._id.toString())) {
            report.included.push(place);
            return;
        }

        // Place exists but could not be scheduled.
        report.unplanned.push({
            name: place,
            reason:
                previousUnplanned.get(normalizedPlace) ||
                "Could not be scheduled"
        });
    });

    return report;
};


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

        // Capture existing itinerary version BEFORE generation starts.
        const existingItinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        const originalVersion = existingItinerary
            ? existingItinerary.__v
            : null;

        // Hotel is optional for initial itinerary generation.
        let hotel = null;

        if (trip.hotelId) {
            hotel = await Listing.findById(trip.hotelId);

            if (!hotel) {
                return res.status(404).json({
                    message: "Hotel not found"
                });
            }
        }

        const checkIn = new Date(trip.startDate);
        const checkOut = new Date(trip.endDate);

        const nights = Math.ceil(
            (checkOut - checkIn) /
            (1000 * 60 * 60 * 24)
        );

        const totalDays = nights;

        // Calculate remaining activity budget.
        let hotelCost = 0;

        if (hotel) {
            hotelCost = nights * hotel.price;
        }

        const remainingBudget =
            trip.totalBudget - hotelCost;

        if (remainingBudget < 0) {
            return res.status(400).json({
                message: "Hotel cost exceeds the total trip budget"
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

        // Fetch POIs only for this trip's destination.
        const allPOIs = await getDestinationPOIs(
            trip.destination
        );

        if (allPOIs.length === 0) {
            return res.status(404).json({
                message: `No attractions are currently available for ${trip.destination}`,
                destination: trip.destination
            });
        }

        let remainingPOIs = [...allPOIs];

        let dailyRemainingBudget = remainingBudget;

        const startTime = 10 * 60;
        const endTime = 20 * 60;

        let allDays = [];

        // Consolidated must-visit report for the complete trip.
        const combinedMustVisitReport = createMustVisitReport();

        for (let day = 0; day < totalDays; day++) {

            console.log(`Generating Day ${day + 1}`);

            const generated = await generateItinerary(
                preference,
                remainingPOIs,
                hotel,
                startTime,
                endTime,
                dailyRemainingBudget,
                allPOIs
            );

            allDays.push(generated);

            // Merge this day's must-visit report.
            mergeMustVisitReport(
                combinedMustVisitReport,
                generated.mustVisitReport
            );

            const dayCost = generated.reduce((total, item) => {

                const poi = remainingPOIs.find(
                    p => p.name === item.poi
                );

                return total + (poi ? poi.entryCost : 0);

            }, 0);

            dailyRemainingBudget -= dayCost;

            const visitedPOIIds = generated.map(item => {

                const poi = remainingPOIs.find(
                    p => p.name === item.poi
                );

                return poi ? poi._id.toString() : null;

            }).filter(Boolean);

            remainingPOIs = remainingPOIs.filter(
                poi => !visitedPOIIds.includes(
                    poi._id.toString()
                )
            );
        }

        const days = allDays.map((generated, index) => {

            const activities = generated.map(item => {

                const poi = allPOIs.find(
                    p => p.name === item.poi
                );

                if (!poi) return null;

                return {
                    poiId: poi._id,
                    startTime: item.startTime,
                    endTime: item.endTime,
                    travelTime: item.travelTime,
                    estimatedCost: poi.entryCost
                };

            }).filter(Boolean);

            const date = new Date(trip.startDate);
            date.setDate(date.getDate() + index);

            return {
                date,
                activities,
                dailyCost: activities.reduce(
                    (total, activity) =>
                        total + activity.estimatedCost,
                    0
                )
            };
        });

        const totalCost = days.reduce(
            (total, day) => total + day.dailyCost,
            0
        );

        // Prepare the consolidated must-visit report.
        const formattedReport = formatMustVisitReport(
            combinedMustVisitReport
        );

        // Save the generated itinerary safely.
        let itinerary;

        if (existingItinerary) {

            // Update only if nobody modified the itinerary meanwhile.
            itinerary = await Itinerary.findOneAndUpdate(
                {
                    _id: existingItinerary._id,
                    __v: originalVersion
                },
                {
                    $set: {
                        days,
                        totalCost,
                        mustVisitReport: formattedReport
                    },
                    $inc: {
                        __v: 1
                    }
                },
                {
                    new: true,
                    runValidators: true
                }
            );

            if (!itinerary) {
                return res.status(409).json({
                    message: "Itinerary was modified by another request. Please refresh and try again."
                });
            }

        } else {

            // Unique tripId index prevents duplicate first-time itineraries.
            itinerary = new Itinerary({
                tripId: trip._id,
                days,
                totalCost,
                mustVisitReport: formattedReport
            });

            await itinerary.save();
        }

        return res.status(201).json({
            message: "Itinerary generated successfully",
            itinerary,
            mustVisitReport: formattedReport
        });

    } catch (err) {

        console.error("Itinerary Generation Error:", err);

        // Another request may have created the first itinerary.
        if (err.code === 11000) {
            return res.status(409).json({
                message: "An itinerary was already generated for this trip. Please refresh and try again."
            });
        }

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

        res.json({
            itinerary,
            mustVisitReport: itinerary.mustVisitReport
        });

    } catch (err) {

        console.error("Fetch Itinerary Error:", err);

        res.status(500).json({
            message: "Unable to fetch itinerary"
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

        // Capture version before making changes.
        const originalVersion = itinerary.__v;

        const poiId = req.params.poiId;

        let activityFound = false;

        itinerary.days.forEach(day => {
            const originalLength = day.activities.length;

            day.activities = day.activities.filter(
                activity =>
                    activity.poiId.toString() !== poiId
            );

            if (day.activities.length !== originalLength) {
                activityFound = true;
            }

            day.dailyCost = day.activities.reduce(
                (total, activity) =>
                    total + Number(activity.estimatedCost || 0),
                0
            );
        });

        if (!activityFound) {
            return res.status(404).json({
                message: "Activity not found"
            });
        }

        itinerary.totalCost = itinerary.days.reduce(
            (total, day) =>
                total + Number(day.dailyCost || 0),
            0
        );

        // Refresh must-visit report after removing an activity.
        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (preference) {
            const allPOIs = await getDestinationPOIs(
                trip.destination
            );

            itinerary.mustVisitReport = buildMustVisitReport(
                preference,
                allPOIs,
                itinerary,
                itinerary.mustVisitReport
            );
        }

        // Update only if nobody modified the itinerary meanwhile.
        const updatedItinerary = await Itinerary.findOneAndUpdate(
            {
                _id: itinerary._id,
                __v: originalVersion
            },
            {
                $set: {
                    days: itinerary.days,
                    totalCost: itinerary.totalCost,
                    mustVisitReport: itinerary.mustVisitReport
                },
                $inc: {
                    __v: 1
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedItinerary) {
            return res.status(409).json({
                message: "Itinerary was modified by another request. Please refresh and try again."
            });
        }

        return res.json({
            message: "Activity removed successfully",
            itinerary: updatedItinerary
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
        const { tripId, dayIndex } = req.params;
        const index = Number(dayIndex);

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

        // Capture version before making changes.
        const originalVersion = itinerary.__v;

        if (
            !Number.isInteger(index) ||
            index < 0 ||
            !itinerary.days[index]
        ) {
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

        // Day regeneration is hotel-aware.
        const hotel = await Listing.findById(trip.hotelId);

        if (!hotel) {
            return res.status(404).json({
                message: "Hotel not found"
            });
        }

        // Fetch POIs only for this trip's destination.
        const allPOIs = await getDestinationPOIs(
            trip.destination
        );

        if (allPOIs.length === 0) {
            return res.status(404).json({
                message: `No attractions are currently available for ${trip.destination}`,
                destination: trip.destination
            });
        }

        // Collect POIs used on other days.
        const usedPOIIds = [];

        itinerary.days.forEach((day, currentIndex) => {
            if (currentIndex === index) {
                return;
            }

            day.activities.forEach(activity => {
                usedPOIIds.push(activity.poiId.toString());
            });
        });

        // Exclude POIs assigned to other days.
        const availablePOIs = allPOIs.filter(
            poi =>
                !usedPOIIds.includes(poi._id.toString())
        );

        // Calculate total activity budget after hotel cost.
        const nights = Math.ceil(
            (
                new Date(trip.endDate) -
                new Date(trip.startDate)
            ) / (1000 * 60 * 60 * 24)
        );

        if (!Number.isFinite(nights) || nights <= 0) {
            return res.status(400).json({
                message: "Invalid trip dates"
            });
        }

        const hotelCost = nights * Number(hotel.price);

        const activityBudget =
            Number(trip.totalBudget) - hotelCost;

        if (
            !Number.isFinite(activityBudget) ||
            activityBudget < 0
        ) {
            return res.status(400).json({
                message: "Insufficient budget after hotel expenses"
            });
        }

        // Calculate cost used by all other days.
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

        // Generate a fresh hotel-aware plan.
        const generated = await generateItinerary(
            preference,
            availablePOIs,
            hotel,
            10 * 60,
            20 * 60,
            dayBudget,
            allPOIs
        );

        const activities = generated.map(item => {
            const poi = allPOIs.find(
                p => normalizeName(p.name) === normalizeName(item.poi)
            );

            if (!poi) {
                return null;
            }

            return {
                poiId: poi._id,
                startTime: item.startTime,
                endTime: item.endTime,
                travelTime: item.travelTime,
                estimatedCost: Number(poi.entryCost || 0)
            };
        }).filter(Boolean);

        const dailyCost = activities.reduce(
            (total, activity) =>
                total + activity.estimatedCost,
            0
        );

        if (dailyCost > dayBudget + 0.01) {
            return res.status(400).json({
                message: "Generated activities exceed the available budget"
            });
        }

        // Replace only the selected day.
        itinerary.days[index].activities = activities;
        itinerary.days[index].dailyCost = dailyCost;

        // Recalculate total itinerary activity cost.
        itinerary.totalCost = itinerary.days.reduce(
            (total, day) =>
                total + Number(day.dailyCost || 0),
            0
        );

        if (itinerary.totalCost > activityBudget + 0.01) {
            return res.status(400).json({
                message: "Regenerated itinerary exceeds the available activity budget"
            });
        }

        // Refresh report using all itinerary days.
        itinerary.mustVisitReport = buildMustVisitReport(
            preference,
            allPOIs,
            itinerary,
            itinerary.mustVisitReport
        );

        // Save only if nobody modified the itinerary meanwhile.
        const updatedItinerary = await Itinerary.findOneAndUpdate(
            {
                _id: itinerary._id,
                __v: originalVersion
            },
            {
                $set: {
                    days: itinerary.days,
                    totalCost: itinerary.totalCost,
                    mustVisitReport: itinerary.mustVisitReport
                },
                $inc: {
                    __v: 1
                }
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedItinerary) {
            return res.status(409).json({
                message: "Itinerary was modified by another request. Please refresh and try again."
            });
        }

        return res.json({
            message: "Day regenerated successfully",
            itinerary: updatedItinerary,
            mustVisitReport: updatedItinerary.mustVisitReport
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

        // Capture the current version for concurrency protection.
        const originalVersion = itinerary.__v;

        // 3. Find active disruptions.
        // Include old records without a status field.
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

        // 4. Identify disruptions that actually affect scheduled activities.
        const scheduledPOIIds = new Set();

        itinerary.days.forEach(day => {
            day.activities.forEach(activity => {
                scheduledPOIIds.add(activity.poiId.toString());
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

        // Find only days containing disrupted activities.
        const affectedDayIndexes = [];

        itinerary.days.forEach((day, dayIndex) => {
            const hasDisruptedActivity = day.activities.some(activity =>
                disruptedPOIIds.has(activity.poiId.toString())
            );

            if (hasDisruptedActivity) {
                affectedDayIndexes.push(dayIndex);
            }
        });

        // 5. Load user preferences.
        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        // 6. Fetch destination-specific POIs.
        const allPOIs = await getDestinationPOIs(
            trip.destination
        );

        if (allPOIs.length === 0) {
            return res.status(404).json({
                message: `No attractions are available for ${trip.destination}`
            });
        }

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

        // 8. Calculate total activity budget.
        const checkIn = new Date(trip.startDate);
        const checkOut = new Date(trip.endDate);

        const nights = Math.ceil(
            (checkOut - checkIn) / (1000 * 60 * 60 * 24)
        );

        if (!Number.isFinite(nights) || nights <= 0) {
            return res.status(400).json({
                message: "Invalid trip dates"
            });
        }

        const hotelCost = hotel
            ? nights * Number(hotel.price)
            : 0;

        const activityBudget =
            Number(trip.totalBudget) - hotelCost;

        if (
            !Number.isFinite(activityBudget) ||
            activityBudget < 0
        ) {
            return res.status(400).json({
                message: "Insufficient budget after hotel expenses"
            });
        }

        // 9. Preserve POIs scheduled on unaffected days.
        const usedPOIIds = new Set();

        itinerary.days.forEach((day, dayIndex) => {
            if (affectedDayIndexes.includes(dayIndex)) {
                return;
            }

            day.activities.forEach(activity => {
                usedPOIIds.add(activity.poiId.toString());
            });
        });

        // Disrupted POIs must not be scheduled again.
        disruptedPOIIds.forEach(id => usedPOIIds.add(id));

        // Calculate budget already consumed by unaffected days.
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
        const daysWithoutReplacement = [];

        for (
            let position = 0;
            position < affectedDayIndexes.length;
            position++
        ) {
            const dayIndex = affectedDayIndexes[position];

            const remainingDays =
                affectedDayIndexes.length - position;

            // Divide remaining budget among affected days.
            const dayBudget = remainingBudget / remainingDays;

            const availablePOIs = allPOIs.filter(poi =>
                !usedPOIIds.has(poi._id.toString())
            );

            if (availablePOIs.length === 0) {
                daysWithoutReplacement.push(dayIndex + 1);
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

            // No feasible replacement was found.
            if (generated.length === 0) {
                daysWithoutReplacement.push(dayIndex + 1);
                continue;
            }

            // Convert generated activities into itinerary schema.
            const activities = generated.map(item => {
                const poi = allPOIs.find(
                    p => normalizeName(p.name) === normalizeName(item.poi)
                );

                if (!poi) {
                    throw new Error(
                        `Generated POI could not be found: ${item.poi}`
                    );
                }

                return {
                    poiId: poi._id,
                    startTime: item.startTime,
                    endTime: item.endTime,
                    travelTime: item.travelTime,
                    estimatedCost: Number(poi.entryCost || 0)
                };
            });

            const dailyCost = activities.reduce(
                (total, activity) =>
                    total + activity.estimatedCost,
                0
            );

            // Final daily budget validation.
            if (dailyCost > dayBudget + 0.01) {
                throw new Error(
                    `Generated activities exceed the budget for day ${dayIndex + 1}`
                );
            }

            // Replace only the affected day.
            itinerary.days[dayIndex].activities = activities;
            itinerary.days[dayIndex].dailyCost = dailyCost;

            // Prevent duplicate POIs on subsequent days.
            activities.forEach(activity => {
                usedPOIIds.add(activity.poiId.toString());
            });

            remainingBudget -= dailyCost;

            replannedDays.push(dayIndex + 1);
        }

        // Do not resolve disruptions if any affected day
        // could not receive replacement activities.
        if (daysWithoutReplacement.length > 0) {
            return res.status(422).json({
                success: false,
                message: "Unable to find replacement activities for all affected days. Your existing itinerary has not been changed.",
                daysWithoutReplacement
            });
        }


        // 11. Recalculate total activity cost.
        itinerary.totalCost = itinerary.days.reduce(
            (total, day) => total + Number(day.dailyCost || 0),
            0
        );

        // Final trip-wide budget validation.
        if (itinerary.totalCost > activityBudget + 0.01) {
            return res.status(400).json({
                message: "Re-planned itinerary exceeds the available activity budget"
            });
        }

        // 12. Rebuild must-visit report across all days.
        itinerary.mustVisitReport = buildMustVisitReport(
            preference,
            allPOIs,
            itinerary,
            itinerary.mustVisitReport
        );

        // 13. Atomically save itinerary and resolve disruptions.
        const session = await mongoose.startSession();

        try {
            await session.withTransaction(async () => {

                // Update only if the itinerary version is unchanged.
                const itineraryUpdate = await Itinerary.updateOne(
                    {
                        _id: itinerary._id,
                        __v: originalVersion
                    },
                    {
                        $set: {
                            days: itinerary.days,
                            totalCost: itinerary.totalCost,
                            mustVisitReport: itinerary.mustVisitReport
                        },
                        $inc: {
                            __v: 1
                        }
                    },
                    { session }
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

        // 14. Fetch the committed itinerary.
        const updatedItinerary = await Itinerary.findById(
            itinerary._id
        );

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


module.exports = {
    itineraryGenerator,
    getItinerary,
    deleteItinerary,
    regenerateDay,
    replanItinerary
};
