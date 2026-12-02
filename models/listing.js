
const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const Review = require("./review.js");

const listingSchema = new Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },

    description: {
        type: String,
        trim: true
    },

    image: {
        url: String,
        filename: String
    },

    price: {
        type: Number,
        min: 0
    },

    location: {
        type: String,
        trim: true
    },

    country: {
        type: String,
        trim: true
    },

    listingType: {
        type: String,
        enum: ["hotel", "airbnb"],
        default: "airbnb"
    },

    isSeeded: {
        type: Boolean,
        default: false
    },

    reviews: [{
        type: Schema.Types.ObjectId,
        ref: "Review"
    }],

    owner: {
        type: Schema.Types.ObjectId,
        ref: "User"
    },

    geometry: {
        type: {
        type: String,
        enum: ["Point"],
        required: true,
        default: "Point"
        },

        coordinates: {
        type: [Number],
        required: true,
        validate: {
            validator: function (coordinates) {
            return (
                coordinates.length === 2 &&
                coordinates[0] >= -180 &&
                coordinates[0] <= 180 &&
                coordinates[1] >= -90 &&
                coordinates[1] <= 90
            );
            },
            message: "Coordinates must be [longitude, latitude] with valid geographic ranges"
        }
        }
    },

    // Used to serialize concurrent booking attempts.
    reservationVersion: {
        type: Number,
        default: 0,
        min: 0
    },

    seedKey: {
        type: String,
        unique: true,
        sparse: true,
        trim: true
    },
});

listingSchema.post("findOneAndDelete", async (listing) => {
  if (listing) {
    await Review.deleteMany({
      _id: { $in: listing.reviews }
    });
  }
});

const Listing = mongoose.model("Listing", listingSchema);

module.exports = Listing;
