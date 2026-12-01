const mongoose = require("mongoose");

const Schema = mongoose.Schema;


const activitySchema = new Schema({

    poiId: {
        type: Schema.Types.ObjectId,
        ref: "POI",
        required: true
    },

    startTime: {
        type: Number,
        min: 0,
        max: 1440
    },

    endTime: {
        type: Number,
        min: 0,
        max: 1440
    },

    travelTime: {
        type: Number,
        min: 0,
        default: 0
    },

    estimatedCost: {
        type: Number,
        default: 0,
        min: 0
    }

}, { _id: true });


activitySchema.pre("validate", function () {

    if (
        this.startTime != null &&
        this.endTime != null &&
        this.endTime <= this.startTime
    ) {
        this.invalidate(
            "endTime",
            "End time must be after start time"
        );
    }

});


const daySchema = new Schema({

    date: {
        type: Date,
        required: true
    },

    activities: {
        type: [activitySchema],
        default: []
    },

    dailyCost: {
        type: Number,
        default: 0,
        min: 0
    }

});


const itinerarySchema = new Schema({

    tripId: {
        type: Schema.Types.ObjectId,
        ref: "Trip",
        required: true
    },

    days: {
        type: [daySchema],
        default: []
    },

    totalCost: {
        type: Number,
        default: 0,
        min: 0
    },

    stabilityScore: {
        type: Number,
        default: 1,
        min: 0,
        max: 1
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

        unplanned: {
            type: [{
                name: {
                    type: String,
                    required: true
                },

                reason: {
                    type: String,
                    default: "Could not be scheduled"
                }
            }],
            default: []
        }

    },

    // Whether the user has explicitly saved the itinerary.
    isSaved: {
        type: Boolean,
        default: false
    },

    // When the user last saved the itinerary.
    savedAt: {
        type: Date,
        default: null
    }

}, { timestamps: true });


// One itinerary per trip.
itinerarySchema.index(
    { tripId: 1 },
    { unique: true }
);


module.exports = mongoose.model("Itinerary", itinerarySchema);
