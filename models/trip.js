
const mongoose = require("mongoose");

const Schema = mongoose.Schema;

const tripSchema = new Schema({
    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    destination: {
        type: String,
        required: true,
        trim: true
    },

    startDate: {
        type: Date,
        required: true
    },

    endDate: {
        type: Date,
        required: true
    },

    travellers: {
        type: Number,
        required: true,
        min: 1
    },

    totalBudget: {
        type: Number,
        required: true,
        min: 0
    },

    hotelId: {
        type: Schema.Types.ObjectId,
        ref: "Listing"
    },

    status: {
        type: String,
        enum: ["planned", "active", "completed"],
        default: "planned"
    }

}, { timestamps: true });


// Validate trip dates.
tripSchema.pre("validate", function () {
    if (
        this.startDate &&
        this.endDate &&
        this.endDate <= this.startDate
    ) {
        this.invalidate(
            "endDate",
            "Trip end date must be after start date"
        );
    }
});


// Optimize user trip retrieval.
tripSchema.index({
    userId: 1,
    createdAt: -1
});


module.exports = mongoose.model("Trip", tripSchema);
