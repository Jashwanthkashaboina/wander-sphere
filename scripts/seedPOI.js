
require("dotenv").config();

const mongoose = require("mongoose");
const POI = require("../models/poi.js");

const pois = [
    // HYDERABAD
    {
        name: "Charminar",
        destination: "Hyderabad",
        category: "history",
        location: {
            latitude: 17.3616,
            longitude: 78.4747
        },
        visitDuration: 90,
        entryCost: 25,
        indoorOutdoor: "outdoor",
        popularity: 10
    },
    {
        name: "Nehru Zoological Park",
        destination: "Hyderabad",
        category: "nature",
        location: {
            latitude: 17.3507,
            longitude: 78.4514
        },
        visitDuration: 180,
        entryCost: 100,
        indoorOutdoor: "outdoor",
        popularity: 9
    },
    {
        name: "Salar Jung Museum",
        destination: "Hyderabad",
        category: "history",
        location: {
            latitude: 17.3713,
            longitude: 78.4804
        },
        visitDuration: 120,
        entryCost: 50,
        indoorOutdoor: "indoor",
        popularity: 8
    },
    {
        name: "Golconda Fort",
        destination: "Hyderabad",
        category: "history",
        location: {
            latitude: 17.3833,
            longitude: 78.4011
        },
        visitDuration: 150,
        entryCost: 25,
        indoorOutdoor: "outdoor",
        popularity: 10
    },

    // AMRITSAR
    {
        name: "Golden Temple",
        destination: "Amritsar",
        category: "culture",
        location: {
            latitude: 31.6200,
            longitude: 74.8765
        },
        visitDuration: 120,
        entryCost: 0,
        indoorOutdoor: "outdoor",
        popularity: 10
    },
    {
        name: "Jallianwala Bagh",
        destination: "Amritsar",
        category: "history",
        location: {
            latitude: 31.6200,
            longitude: 74.8800
        },
        visitDuration: 60,
        entryCost: 0,
        indoorOutdoor: "outdoor",
        popularity: 9
    },
    {
        name: "Partition Museum",
        destination: "Amritsar",
        category: "history",
        location: {
            latitude: 31.6240,
            longitude: 74.8765
        },
        visitDuration: 90,
        entryCost: 0,
        indoorOutdoor: "indoor",
        popularity: 8
    },
    {
        name: "Wagah Border",
        destination: "Amritsar",
        category: "culture",
        location: {
            latitude: 31.6043,
            longitude: 74.5735
        },
        visitDuration: 120,
        entryCost: 0,
        indoorOutdoor: "outdoor",
        popularity: 10
    }
];

async function seedPOIs() {
    try {
        await mongoose.connect(process.env.ATLASDB_URL);

        console.log("MongoDB connected");

        const operations = pois.map(poi => ({
            updateOne: {
                filter: {
                    name: poi.name,
                    destination: poi.destination
                },
                update: {
                    $set: poi
                },
                upsert: true
            }
        }));

        const result = await POI.bulkWrite(operations);

        console.log("POIs seeded successfully");
        console.log("Inserted:", result.upsertedCount);
        console.log("Updated:", result.modifiedCount);

    } catch (err) {
        console.error("POI Seeding Error:", err);
    } finally {
        await mongoose.connection.close();
    }
}

seedPOIs();
