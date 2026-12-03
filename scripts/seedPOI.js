
require("dotenv").config();

const mongoose = require("mongoose");
const POI = require("../models/poi.js");

const VERIFIED_DATE = new Date("2026-12-03");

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
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,
        indoorOutdoor: "outdoor",
        popularity: 10,
        source: "manual"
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
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,
        indoorOutdoor: "outdoor",
        popularity: 9,
        source: "manual"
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
        costStatus: "paid",
        costSource: "official_museum_website",
        costSourceUrl: "https://salarjungmuseum.in/entry-fees/",
        costVerifiedAt: VERIFIED_DATE,
        indoorOutdoor: "indoor",
        popularity: 8,
        source: "manual"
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
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,
        indoorOutdoor: "outdoor",
        popularity: 10,
        source: "manual"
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
        costStatus: "free",
        costSource: "official_visitor_guide",
        costSourceUrl:
            "https://www.goldentempleamritsar.org/pdfs/international-visitors/global-guide/index.php",
        costVerifiedAt: VERIFIED_DATE,
        indoorOutdoor: "outdoor",
        popularity: 10,
        source: "manual"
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
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,
        indoorOutdoor: "outdoor",
        popularity: 9,
        source: "manual"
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
        entryCost: 10,
        costStatus: "paid",
        costSource: "official_museum_website",
        costSourceUrl:
            "https://www.partitionmuseum.org/visit-the-museum-5",
        costVerifiedAt: VERIFIED_DATE,
        indoorOutdoor: "indoor",
        popularity: 8,
        source: "manual"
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
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,
        indoorOutdoor: "outdoor",
        popularity: 10,
        source: "manual"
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
