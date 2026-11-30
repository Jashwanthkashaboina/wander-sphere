
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const preferenceSchema = new Schema({

    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        unique: true
    },

    interests: [{
        type: String,
        trim: true
    }],

    budgetLevel: {
        type: String,
        enum: ["low", "medium", "high"],
        required: true,
        trim: true
    },

    travelPace: {
        type: String,
        enum: ["relaxed", "moderate", "packed"],
        required: true,
        trim: true
    },

    preferredActivities: [{
        type: String,
        trim: true
    }],

    mustVisitPlaces: [{
        type: String,
        trim: true
    }]

}, { timestamps: true });

module.exports = mongoose.model("Preference", preferenceSchema);
