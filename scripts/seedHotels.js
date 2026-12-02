
require("dotenv").config();

const mongoose = require("mongoose");
const Listing = require("../models/listing.js");
const { data: hotelData } = require("../init/geoCodedHotel.js");
console.log("Loaded hotel records:", hotelData.length);

const APPLY_MODE = process.argv.includes("--apply");

function createSeedKey(hotel) {
  return `${hotel.title}-${hotel.location}-${hotel.country || "India"}`
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function prepareHotel(hotel) {
  return {
    ...hotel,
    seedKey: createSeedKey(hotel),
    listingType: "hotel",
    isSeeded: true,
    country: hotel.country || "India",
    reviews: [],
    reservationVersion: 0
  };
}

function validateHotels(hotels) {
  const errors = [];
  const seedKeys = new Set();

  hotels.forEach((hotel, index) => {
    const key = createSeedKey(hotel);

    if (!hotel.title || !hotel.location) {
      errors.push(`Record ${index + 1}: Missing title or location`);
    }

    if (!hotel.price || hotel.price <= 0) {
      errors.push(`Record ${index + 1}: Invalid price`);
    }

    if (
      !hotel.geometry ||
      !Array.isArray(hotel.geometry.coordinates) ||
      hotel.geometry.coordinates.length !== 2
    ) {
      errors.push(`Record ${index + 1}: Invalid coordinates`);
    } else {
      const [longitude, latitude] = hotel.geometry.coordinates;

      if (
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90
      ) {
        errors.push(`Record ${index + 1}: Coordinates out of range`);
      }
    }

    if (seedKeys.has(key)) {
      errors.push(`Duplicate seedKey: ${key}`);
    }

    seedKeys.add(key);
  });

  return errors;
}

async function seedHotels() {
  try {
    if (!process.env.ATLASDB_URL) {
      throw new Error("ATLASDB_URL is missing from environment variables");
    }

    if (!Listing.schema.path("seedKey")) {
      throw new Error(
        "seedKey is missing from Listing schema. Add it before running this script."
      );
    }

    if (!Array.isArray(hotelData) || hotelData.length === 0) {
      throw new Error("Hotel dataset is empty or invalid");
    }

    const errors = validateHotels(hotelData);

    if (errors.length > 0) {
      console.error("\nValidation failed:\n");
      errors.forEach(error => console.error(`- ${error}`));
      return;
    }

    await mongoose.connect(process.env.ATLASDB_URL);
    console.log("Connected to MongoDB Atlas");

    const preparedHotels = hotelData.map(prepareHotel);

    const seedKeys = preparedHotels.map(hotel => hotel.seedKey);

    const existingHotels = await Listing.find({
      seedKey: { $in: seedKeys }
    }).lean();

    const existingMap = new Map(
      existingHotels.map(hotel => [hotel.seedKey, hotel])
    );

    let insertCount = 0;
    let updateCount = 0;

    console.log("\n========== HOTEL SEED PREVIEW ==========\n");

    for (const hotel of preparedHotels) {
      const existing = existingMap.get(hotel.seedKey);

      if (existing) {
        updateCount++;
        console.log(`[UPDATE] ${hotel.title} - ${hotel.location}`);
      } else {
        insertCount++;
        console.log(`[INSERT] ${hotel.title} - ${hotel.location}`);
      }
    }

    console.log("\n========== SUMMARY ==========");
    console.log(`Dataset records : ${preparedHotels.length}`);
    console.log(`New hotels      : ${insertCount}`);
    console.log(`Existing hotels : ${updateCount}`);
    console.log(`Mode            : ${APPLY_MODE ? "APPLY" : "DRY RUN"}`);

    if (!APPLY_MODE) {
      console.log("\nDry run completed. No database changes made.");
      console.log("Review the output before running with --apply.");
      return;
    }

    console.log("\nApplying hotel inventory changes...\n");

    let applied = 0;

    for (const hotel of preparedHotels) {
      const { seedKey, ...hotelFields } = hotel;

      await Listing.updateOne(
        { seedKey },
        {
          $set: {
            ...hotelFields,
            seedKey
          }
        },
        {
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true
        }
      );

      applied++;
    }

    console.log(`Successfully processed ${applied} hotel records.`);

    const finalCount = await Listing.countDocuments({
      listingType: "hotel",
      isSeeded: true
    });

    console.log(`Total seeded hotels in database: ${finalCount}`);
    console.log("\nHotel inventory seeding completed.");
  } catch (error) {
    console.error("\nHotel seeding failed:", error);
  } finally {
    await mongoose.disconnect();
    console.log("MongoDB connection closed.");
  }
}

seedHotels();
