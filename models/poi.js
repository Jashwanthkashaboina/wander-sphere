
const mongoose = require("mongoose");

const Schema = mongoose.Schema;

const poiSchema = new Schema({

    name: {
        type: String,
        required: true,
        trim: true
    },

    destination: {
        type: String,
        required: true,
        trim: true,
        index: true
    },

    category: {
        type: String,
        required: true,
        trim: true
    },

    location: {
        latitude: {
            type: Number,
            min: -90,
            max: 90
        },

        longitude: {
            type: Number,
            min: -180,
            max: 180
        }
    },

    openingHours: {
        open: String,
        close: String
    },

    visitDuration: {
        type: Number,
        required: true,
        min: 1
    },

    entryCost: {
        type: Number,
        default: null,
        min: 0
    },

    costStatus: {
        type: String,
        enum: ["free", "paid", "unknown"],
        default: "unknown"
    },

    costSource: {
        type: String,
        default: null,
        trim: true
    },

    // Official website or ticket-page URL
    costSourceUrl: {
        type: String,
        default: null,
        trim: true
    },

    // Date when the admission price was verified
    costVerifiedAt: {
        type: Date,
        default: null
    },

    indoorOutdoor: {
        type: String,
        enum: ["indoor", "outdoor"]
    },

    popularity: {
        type: Number,
        default: 0,
        min: 0
    },

    source: {
        type: String,
        enum: ["manual", "opentripmap"],
        default: "manual"
    },

    externalId: {
        type: String,
        sparse: true,
        unique: true
    }

}, { timestamps: true });


module.exports = mongoose.model("POI", poiSchema);
