
const mongoose = require("mongoose");

const Trip = require("../models/trip.js");
const Disruption = require("../models/disruption.js");
const Itinerary = require("../models/itinerary.js");
const POI = require("../models/poi.js");


// =====================================================
// CREATE DISRUPTION
// =====================================================

module.exports.createDisruption = async (req, res) => {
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

        const {
            type,
            severity,
            affectedPOI,
            affectedRoute,
            description
        } = req.body;

        // Validate disruption type.
        if (!["weather", "traffic"].includes(type)) {
            return res.status(400).json({
                message: "Invalid disruption type"
            });
        }

        // Validate severity.
        if (!["low", "medium", "high"].includes(severity)) {
            return res.status(400).json({
                message: "Invalid disruption severity"
            });
        }

        if (
            typeof description !== "string" ||
            !description.trim()
        ) {
            return res.status(400).json({
                message: "Disruption description is required"
            });
        }

        // Validate affected POI when supplied.
        if (affectedPOI) {
            if (!mongoose.isValidObjectId(affectedPOI)) {
                return res.status(400).json({
                    message: "Invalid affected POI"
                });
            }

            const poi = await POI.findOne({
                _id: affectedPOI,
                destination: new RegExp(
                    `^${String(trip.destination).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
                    "i"
                )
            });

            if (!poi) {
                return res.status(400).json({
                    message: "Affected POI does not belong to this trip destination"
                });
            }
        }

        if (!affectedPOI && !affectedRoute) {
            return res.status(400).json({
                message: "An affected POI or route is required"
            });
        }

        const disruption = new Disruption({
            tripId: trip._id,
            type,
            severity,
            affectedPOI: affectedPOI || undefined,
            affectedRoute,
            description: description.trim(),
            status: "active"
        });

        await disruption.save();

        return res.status(201).json({
            message: "Disruption created successfully",
            disruption
        });

    } catch (err) {
        console.error("Disruption Creation Error:", err);

        return res.status(500).json({
            message: "Unable to create disruption"
        });
    }
};


// =====================================================
// GET DISRUPTIONS
// =====================================================

module.exports.getDisruptions = async (req, res) => {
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

        const disruptions = await Disruption.find({
            tripId: trip._id
        })
            .populate("affectedPOI")
            .sort({ detectedAt: -1 });

        return res.json({
            disruptions
        });

    } catch (err) {
        console.error("Disruption Fetch Error:", err);

        return res.status(500).json({
            message: "Unable to fetch disruptions"
        });
    }
};


// =====================================================
// CHECK DISRUPTIONS AGAINST ITINERARY
// =====================================================

module.exports.checkDisruption = async (req, res) => {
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

        // Only active medium/high disruptions require replanning.
        const disruptions = await Disruption.find({
            tripId: trip._id,
            status: "active",
            severity: { $in: ["medium", "high"] },
            type: { $in: ["weather", "traffic"] }
        }).populate("affectedPOI");

        const affectedActivities = [];

        for (const disruption of disruptions) {
            if (!disruption.affectedPOI) {
                continue;
            }

            for (let dayIndex = 0; dayIndex < itinerary.days.length; dayIndex++) {
                const day = itinerary.days[dayIndex];

                for (const activity of day.activities) {
                    if (
                        activity.poiId.toString() ===
                        disruption.affectedPOI._id.toString()
                    ) {
                        affectedActivities.push({
                            day: day.date,
                            dayIndex,
                            poiId: activity.poiId,
                            poiName: disruption.affectedPOI.name,
                            disruptionId: disruption._id,
                            type: disruption.type,
                            severity: disruption.severity,
                            description: disruption.description
                        });
                    }
                }
            }
        }

        const requiresReplanning =
            affectedActivities.length > 0;

        return res.json({
            requiresReplanning,
            affectedActivities,
            message: requiresReplanning
                ? "Disruption affects itinerary. Re-planning required."
                : "No active disruption affects the itinerary."
        });

    } catch (err) {
        console.error("Disruption Check Error:", err);

        return res.status(500).json({
            message: "Unable to check disruption"
        });
    }
};
