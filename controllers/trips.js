
const Trip = require("../models/trip.js");
const Listing = require("../models/listing.js");
const calculateHotelScore = require("../utils/hotelScorer.js");
const Itinerary = require("../models/itinerary.js");
const Preference = require("../models/preference.js");
const POI = require("../models/poi.js");
const generateItinerary = require("../utils/itineraryGenerator.js");
const getWeather = require("../utils/getWeather.js");
const detectWeatherDisruption = require("../utils/weatherDisruptionDetector.js");
const Disruption = require("../models/disruption.js");
const resolveIndianDestination = require("../utils/destinationService.js");
const getOrDiscoverDestinationPOIs = require("../utils/destinationPOIService.js");
const mongoose = require("mongoose");

// Fetch POIs belonging only to the requested destination.
const getDestinationPOIs = async (destination) => {
    const normalizedDestination = String(destination || "").trim();

    if (!normalizedDestination) {
        return [];
    }

    const escapedDestination = normalizedDestination.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    return POI.find({
        destination: {
            $regex: `^${escapedDestination}$`,
            $options: "i"
        }
    });
};


// =========================
// Hotel Discovery Helpers
// =========================

const HOTEL_SEARCH_RADIUS_KM = 30;


// Calculate distance using Haversine formula.
const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const earthRadius = 6371;

    const toRadians = (degree) => {
        return degree * (Math.PI / 180);
    };

    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);

    const c =
        2 * Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return earthRadius * c;
};


// Get valid POI coordinates from itinerary.
const getItineraryCoordinates = (itinerary) => {
    const coordinates = [];

    for (const day of itinerary.days) {
        for (const activity of day.activities) {
            const poi = activity.poiId;

            if (!poi || !poi.location) {
                continue;
            }

            const latitude = Number(poi.location.latitude);
            const longitude = Number(poi.location.longitude);

            if (
                !Number.isFinite(latitude) ||
                !Number.isFinite(longitude) ||
                latitude < -90 ||
                latitude > 90 ||
                longitude < -180 ||
                longitude > 180
            ) {
                continue;
            }

            coordinates.push({
                latitude,
                longitude
            });
        }
    }

    return coordinates;
};


// Find hotels near itinerary POIs.
const findNearbyHotels = async (itinerary) => {
    const poiCoordinates =
        getItineraryCoordinates(itinerary);

    if (poiCoordinates.length === 0) {
        return [];
    }

    // Fetch only listings classified as hotels.
    const hotels = await Listing.find({
        listingType: "hotel",
        "geometry.coordinates": { $exists: true }
    });

    const nearbyHotels = [];

    for (const hotel of hotels) {
        if (
            !hotel.geometry ||
            !Array.isArray(hotel.geometry.coordinates) ||
            hotel.geometry.coordinates.length < 2
        ) {
            continue;
        }

        // GeoJSON coordinates: [longitude, latitude].
        const longitude = Number(
            hotel.geometry.coordinates[0]
        );

        const latitude = Number(
            hotel.geometry.coordinates[1]
        );

        if (
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            continue;
        }

        let minimumDistance = Infinity;

        for (const poi of poiCoordinates) {
            const distance = calculateDistance(
                latitude,
                longitude,
                poi.latitude,
                poi.longitude
            );

            minimumDistance = Math.min(
                minimumDistance,
                distance
            );
        }

        if (minimumDistance <= HOTEL_SEARCH_RADIUS_KM) {
            nearbyHotels.push({
                hotel,
                distanceFromNearestPOI: Number(
                    minimumDistance.toFixed(2)
                )
            });
        }
    }

    return nearbyHotels;
};


// =========================
// Create Trip
// =========================


module.exports.createTrip = async (req, res) => {
    try {
        const {
            destination,
            startDate,
            endDate,
            travellers,
            totalBudget,
            hotelId
        } = req.body;

        let resolvedDestination;

        try {
            resolvedDestination =
                await resolveIndianDestination(destination);

        } catch (error) {
            console.error(
                "Destination Validation Error:",
                error.message
            );

            return res.status(503).json({
                message: "Unable to verify the destination. Please try again."
            });
        }

        if (!resolvedDestination) {
            return res.status(400).json({
                message: "Please enter a valid Indian city or destination."
            });
        }

        const trip = new Trip({
            userId: req.user._id,

            destination: resolvedDestination.name,

            destinationLocation: {
                latitude: resolvedDestination.latitude,
                longitude: resolvedDestination.longitude
            },

            startDate,
            endDate,
            travellers,
            totalBudget,
            hotelId: hotelId || null
        });

        await trip.save();

        return res.status(201).json({
            message: "Trip created successfully",
            trip
        });

    } catch (err) {
        console.error("Trip Creation Error:", err);

        return res.status(500).json({
            message: "Unable to create trip"
        });
    }
};



// =========================
// Get Trip
// =========================

module.exports.getTrip = async (req, res) => {
    try {
        const trip = await Trip.findOne({
            _id: req.params.tripId,
            userId: req.user._id
        }).populate("hotelId");

        if (!trip) {
            return res.status(404).json({
                message: "Trip not found"
            });
        }

        res.json(trip);

    } catch (err) {
        console.error(err);

        res.status(500).json({
            message: "Unable to fetch trip"
        });
    }
};



// =========================
// Get User's Saved Trips
// =========================

module.exports.getSavedTrips = async (req, res) => {

    try {

        const savedItineraries = await Itinerary
            .find({
                isSaved: true
            })
            .sort({
                savedAt: -1
            })
            .populate({
                path: "tripId",
                match: {
                    userId: req.user._id
                },
                populate: {
                    path: "hotelId"
                }
            })
            .populate("days.activities.poiId");

        // Exclude itineraries belonging to other users.
        const trips = savedItineraries
            .filter(itinerary => itinerary.tripId)
            .map(itinerary => ({
                trip: itinerary.tripId,
                itinerary
            }));

        return res.json({
            success: true,
            count: trips.length,
            trips
        });

    } catch (err) {

        console.error("Saved Trips Fetch Error:", err);

        return res.status(500).json({
            message: "Unable to fetch saved trips"
        });

    }

};



// =========================
// Get Nearby Hotels
// =========================

module.exports.getHotels = async (req, res) => {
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

        const itinerary = await Itinerary
            .findOne({
                tripId: trip._id
            })
            .populate("days.activities.poiId");

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        const nearbyHotels =
            await findNearbyHotels(itinerary);

        const hotels = nearbyHotels.map(item => ({
            ...item.hotel.toObject(),
            distanceFromNearestPOI:
                item.distanceFromNearestPOI
        }));

        res.json({
            hotels,
            searchRadiusKm: HOTEL_SEARCH_RADIUS_KM
        });

    } catch (err) {
        console.error("Hotel Fetch Error:", err);

        res.status(500).json({
            message: "Unable to fetch hotels"
        });
    }
};


// =========================
// Get Hotel Recommendation
// =========================

module.exports.getHotelRecomendation = async (req, res) => {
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

        const itinerary = await Itinerary
            .findOne({
                tripId: trip._id
            })
            .populate("days.activities.poiId");

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        const nearbyHotels =
            await findNearbyHotels(itinerary);

        const recommendations = [];

        for (const item of nearbyHotels) {
            const hotel = item.hotel;

            const result = await calculateHotelScore(
                hotel,
                trip,
                itinerary
            );

            if (result === -1) {
                continue;
            }

            recommendations.push({
                hotel,
                score: result.score,
                averageTravelTime:
                    result.averageTravelTime,
                distanceFromNearestPOI:
                    item.distanceFromNearestPOI
            });
        }

        recommendations.sort(
            (a, b) => b.score - a.score
        );

        res.json({
            recommendations,
            searchRadiusKm: HOTEL_SEARCH_RADIUS_KM
        });

    } catch (err) {
        console.error(
            "Hotel Recommendation Error:",
            err
        );

        res.status(500).json({
            message: "Unable to generate hotel recommendations"
        });
    }
};


// =========================
// Select / Remove Hotel
// =========================

module.exports.selectHotel = async (req, res) => {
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

        // Determine whether a hotel is being selected or removed.
        let hotel = null;

        if (req.body.hotelId) {
            if (!mongoose.isValidObjectId(req.body.hotelId)) {
                return res.status(400).json({
                    message: "Invalid hotel ID"
                });
            }

            // Only records explicitly classified as hotels can be selected.
            hotel = await Listing.findOne({
                _id: req.body.hotelId,
                listingType: "hotel"
            });

            if (!hotel) {
                return res.status(404).json({
                    message: "Hotel not found"
                });
            }
        }

        // Fetch existing itinerary.
        const existingItinerary = await Itinerary.findOne({
            tripId: trip._id
        });

        if (!existingItinerary) {
            return res.status(404).json({
                message: "Itinerary not found. Generate an itinerary first."
            });
        }

        // Capture itinerary version for concurrency protection.
        const originalVersion = existingItinerary.__v;

        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        // Validate trip dates.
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

        // Calculate hotel and activity budgets.
        const totalBudget = Number(trip.totalBudget);

        if (!Number.isFinite(totalBudget) || totalBudget < 0) {
            return res.status(400).json({
                message: "Invalid trip budget"
            });
        }

        const nightlyRate = hotel ? Number(hotel.price) : 0;

        if (!Number.isFinite(nightlyRate) || nightlyRate < 0) {
            return res.status(400).json({
                message: "Selected hotel has an invalid price"
            });
        }

        const hotelCost = nights * nightlyRate;

        // When hotel is removed, hotelCost becomes zero
        // and the full trip budget becomes available.
        const activityBudget = totalBudget - hotelCost;

        if (activityBudget < 0) {
            return res.status(400).json({
                message: "Hotel cost exceeds the total trip budget",
                hotelCost,
                totalBudget
            });
        }

        // Fetch existing POIs or dynamically discover them.
        
        let destinationLocation = trip.destinationLocation;

        // Support older trips that were created before coordinates were stored.
        if (
            !destinationLocation ||
            !Number.isFinite(destinationLocation.latitude) ||
            !Number.isFinite(destinationLocation.longitude)
        ) {
            const resolvedDestination =
                await resolveIndianDestination(trip.destination);

            if (!resolvedDestination) {
                throw new Error(
                    "Unable to resolve verified coordinates for this trip destination"
                );
            }

            destinationLocation = {
                latitude: resolvedDestination.latitude,
                longitude: resolvedDestination.longitude
            };

            trip.destination = resolvedDestination.name;
            trip.destinationLocation = destinationLocation;

            await trip.save();
        }

        const allPOIs = await getOrDiscoverDestinationPOIs(
            trip.destination,
            destinationLocation
        );


        let remainingPOIs = [...allPOIs];
        let dailyRemainingBudget = activityBudget;

        const startTime = 10 * 60;
        const endTime = 20 * 60;

        const newDays = [];

        // Resolve generated POI names to database documents.
        const poiByName = new Map(
            allPOIs.map(poi => [poi.name, poi])
        );

        // Consolidate must-visit results across all days.
        const includedMustVisits = new Set();
        const unavailableMustVisits = new Set();
        const unplannedMustVisits = new Map();

        // Generate itinerary for every trip day.
        for (let dayIndex = 0; dayIndex < nights; dayIndex++) {
            const generated = await generateItinerary(
                preference,
                [...remainingPOIs],
                hotel,
                startTime,
                endTime,
                dailyRemainingBudget,
                allPOIs
            );

            const activities = generated.map(item => {
                const poi = poiByName.get(item.poi);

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
                    estimatedCost: Number(poi.entryCost) || 0
                };
            });

            const dailyCost = activities.reduce(
                (total, activity) =>
                    total + activity.estimatedCost,
                0
            );

            const date = new Date(
                checkIn.getTime() +
                dayIndex * 24 * 60 * 60 * 1000
            );

            newDays.push({
                date,
                activities,
                dailyCost
            });

            // Merge must-visit results from this day.
            const report = generated.mustVisitReport || {};

            (report.included || []).forEach(name => {
                includedMustVisits.add(name);
                unavailableMustVisits.delete(name);
                unplannedMustVisits.delete(name);
            });

            (report.unavailable || []).forEach(name => {
                if (!includedMustVisits.has(name)) {
                    unavailableMustVisits.add(name);
                }
            });

            (report.unplanned || []).forEach(item => {
                if (
                    !includedMustVisits.has(item.name) &&
                    !unavailableMustVisits.has(item.name)
                ) {
                    unplannedMustVisits.set(item.name, item);
                }
            });

            // Deduct today's activity cost.
            dailyRemainingBudget -= dailyCost;

            // Prevent duplicate POIs on subsequent days.
            const visitedPOIIds = new Set(
                activities.map(activity =>
                    activity.poiId.toString()
                )
            );

            remainingPOIs = remainingPOIs.filter(
                poi => !visitedPOIIds.has(
                    poi._id.toString()
                )
            );
        }

        const totalActivityCost = newDays.reduce(
            (total, day) => total + day.dailyCost,
            0
        );

        // Final budget validation.
        if (totalActivityCost > activityBudget + 0.01) {
            return res.status(400).json({
                message: "Generated itinerary exceeds the available activity budget"
            });
        }

        const mustVisitReport = {
            included: [...includedMustVisits],
            unavailable: [...unavailableMustVisits],
            unplanned: [...unplannedMustVisits.values()]
        };

        // Save hotel selection/removal and itinerary atomically.
        const session = await mongoose.startSession();

        try {
            await session.withTransaction(async () => {
                const updatedTrip = await Trip.updateOne(
                    {
                        _id: trip._id,
                        userId: req.user._id
                    },
                    {
                        $set: {
                            hotelId: hotel ? hotel._id : null
                        }
                    },
                    { session }
                );

                if (updatedTrip.matchedCount !== 1) {
                    throw new Error(
                        "Unable to update trip hotel."
                    );
                }

                const updatedItinerary = await Itinerary.updateOne(
                    {
                        _id: existingItinerary._id,
                        __v: originalVersion
                    },
                    {
                        $set: {
                            days: newDays,
                            totalCost: totalActivityCost,
                            mustVisitReport,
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

                if (updatedItinerary.matchedCount !== 1) {
                    const error = new Error(
                        "Itinerary was modified by another request. Please refresh and try again."
                    );

                    error.statusCode = 409;

                    throw error;
                }
            });

        } finally {
            await session.endSession();
        }

        const updatedItinerary = await Itinerary.findById(
            existingItinerary._id
        );

        return res.json({
            success: true,
            message: hotel
                ? "Hotel selected and itinerary re-optimized successfully"
                : "Hotel removed and itinerary re-optimized successfully",
            hotelId: hotel ? hotel._id : null,
            hotelCost,
            activityBudget,
            itinerary: updatedItinerary
        });

    } catch (err) {
        console.error("Select Hotel Error:", err);

        return res.status(err.statusCode || 500).json({
            message: err.statusCode
                ? err.message
                : "Unable to update hotel and re-optimize itinerary"
        });
    }
};


// =========================
// Check Weather Disruption
// =========================

module.exports.checkWeatherDisruption = async (req, res) => {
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

        const itinerary = await Itinerary
            .findOne({
                tripId: trip._id
            })
            .populate("days.activities.poiId");

        if (!itinerary) {
            return res.status(404).json({
                message: "Itinerary not found"
            });
        }

        const affectedActivities = [];
        const failedActivities = [];

        for (let dayIndex = 0; dayIndex < itinerary.days.length; dayIndex++) {
            const day = itinerary.days[dayIndex];

            for (const activity of day.activities) {
                const poi = activity.poiId;

                if (!poi || !poi.location) {
                    continue;
                }

                let failureStage = "weather_fetch";

                try {
                    const weather = await getWeather(
                        poi.location.latitude,
                        poi.location.longitude
                    );

                    failureStage = "disruption_processing";

                    const disrupted = detectWeatherDisruption(
                        weather,
                        poi
                    );

                    if (!disrupted) {
                        // Resolve an existing active disruption if weather improves.
                        await Disruption.findOneAndUpdate(
                            {
                                tripId: trip._id,
                                type: "weather",
                                affectedPOI: poi._id,
                                status: "active"
                            },
                            {
                                $set: {
                                    status: "resolved",
                                    resolvedAt: new Date()
                                }
                            },
                            {
                                new: true,
                                runValidators: true
                            }
                        );

                        continue;
                    }

                    // Find or create an active weather disruption.
                    let disruption;

                    try {
                        disruption = await Disruption.findOneAndUpdate(
                            {
                                tripId: trip._id,
                                type: "weather",
                                affectedPOI: poi._id,
                                status: "active"
                            },
                            {
                                $set: {
                                    severity: weather.condition === "Thunderstorm"
                                        ? "high"
                                        : "medium",
                                    description: `Weather disruption detected at ${poi.name}: ${weather.condition}`
                                },
                                $setOnInsert: {
                                    detectedAt: new Date()
                                }
                            },
                            {
                                upsert: true,
                                new: true,
                                setDefaultsOnInsert: true,
                                runValidators: true
                            }
                        );

                    } catch (error) {
                        if (error.code !== 11000) {
                            throw error;
                        }

                        disruption = await Disruption.findOne({
                            tripId: trip._id,
                            type: "weather",
                            affectedPOI: poi._id,
                            status: "active"
                        });

                        if (!disruption) {
                            throw error;
                        }
                    }

                    affectedActivities.push({
                        day: day.date,
                        dayIndex,
                        poiId: poi._id,
                        poiName: poi.name,
                        disruptionId: disruption._id,
                        type: disruption.type,
                        severity: disruption.severity,
                        weather
                    });

                } catch (error) {
                    console.error(
                        `Weather check failed for ${poi.name}:`,
                        error.message
                    );

                    failedActivities.push({
                        day: day.date,
                        dayIndex,
                        poiName: poi.name,
                        reason: failureStage
                    });
                }
            }
        }

        const requiresReplanning = affectedActivities.length > 0;

        return res.json({
            requiresReplanning,
            affectedActivities,
            failedActivities,
            message: requiresReplanning
                ? "Weather disruptions affect your itinerary."
                : failedActivities.length > 0
                    ? "Some activities could not be checked or processed."
                    : "No weather disruption detected."
        });

    } catch (err) {
        console.error("Weather Disruption Error:", err);

        return res.status(500).json({
            message: "Unable to check weather disruption"
        });
    }
};
