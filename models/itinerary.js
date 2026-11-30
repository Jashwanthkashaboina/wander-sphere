
const mongoose = require("mongoose");

const Schema = mongoose.Schema;

const itinerarySchema = new Schema({

    tripId: {
        type: Schema.Types.ObjectId,
        ref: "Trip",
        required: true
    },

    days: [
        {
            date: {
                type: Date,
                required: true
            },

            activities: [
                {
                    poiId: {
                        type: Schema.Types.ObjectId,
                        ref: "POI",
                        required: true
                    },

                    startTime: {
                        type: Number,
                        min: 0
                    },

                    endTime: {
                        type: Number,
                        min: 0
                    },

                    travelTime: {
                        type: Number,
                        min: 0
                    },

                    estimatedCost: {
                        type: Number,
                        default: 0,
                        min: 0
                    }
                }
            ],

            dailyCost: {
                type: Number,
                default: 0,
                min: 0
            }
        }
    ],

    totalCost: {
        type: Number,
        default: 0,
        min: 0
    },

    stabilityScore: {
        type: Number,
        default: 1
    },

    mustVisitReport: {
        included: {
            type: [String],
            default: []
        },

        unavailable: {
            type: [String],
            default: []
        },

        unplanned: [
            {
                name: {
                    type: String,
                    required: true
                },

                reason: {
                    type: String,
                    default: "Could not be scheduled"
                }
            }
        ]
    }

}, { timestamps: true });


// One itinerary per trip.
itinerarySchema.index(
    { tripId: 1 },
    { unique: true }
);


module.exports = mongoose.model("Itinerary", itinerarySchema);
