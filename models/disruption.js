
const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const disruptionSchema = new Schema({

    tripId: {
        type: Schema.Types.ObjectId,
        ref: "Trip",
        required: true
    },

    type: {
        type: String,
        enum: ["weather", "traffic"],
        required: true
    },

    severity: {
        type: String,
        enum: ["low", "medium", "high"],
        required: true
    },

    affectedPOI: {
        type: Schema.Types.ObjectId,
        ref: "POI",
        default: null
    },

    affectedRoute: {
        from: String,
        to: String
    },

    description: {
        type: String,
        required: true,
        trim: true
    },

    status: {
        type: String,
        enum: ["active", "resolved"],
        default: "active",
        required: true
    },

    detectedAt: {
        type: Date,
        default: Date.now
    },

    resolvedAt: {
        type: Date,
        default: null
    }

}, { timestamps: true });


// Efficiently find disruptions for a trip.
disruptionSchema.index({
    tripId: 1,
    status: 1,
    type: 1
});


// Prevent duplicate active weather disruptions
// for the same POI within the same trip.
disruptionSchema.index(
    {
        tripId: 1,
        type: 1,
        affectedPOI: 1
    },
    {
        unique: true,
        partialFilterExpression: {
            status: "active",
            type: "weather",
            affectedPOI: { $type: "objectId" }
        }
    }
);

module.exports = mongoose.model("Disruption", disruptionSchema);
