
const POI = require("../models/poi.js");

// Store normalized POIs without overwriting existing records.
const storeDiscoveredPOIs = async (normalizedPOIs) => {

    if (!Array.isArray(normalizedPOIs) || normalizedPOIs.length === 0) {
        return {
            insertedCount: 0,
            skippedCount: 0
        };
    }

    const validPOIs = normalizedPOIs.filter(poi => {

        return (
            poi &&
            typeof poi.name === "string" &&
            poi.name.trim() &&
            typeof poi.destination === "string" &&
            poi.destination.trim() &&
            typeof poi.externalId === "string" &&
            poi.externalId.trim() &&
            poi.source === "opentripmap" &&
            poi.location &&
            Number.isFinite(poi.location.latitude) &&
            Number.isFinite(poi.location.longitude) &&
            poi.visitDuration > 0 &&
            poi.entryCost >= 0
        );
    });

    if (validPOIs.length === 0) {
        return {
            insertedCount: 0,
            skippedCount: normalizedPOIs.length
        };
    }

    // Remove duplicate external IDs within the same API response.
    const uniquePOIs = new Map();

    for (const poi of validPOIs) {
        uniquePOIs.set(poi.externalId, poi);
    }

    const operations = [];

    for (const poi of uniquePOIs.values()) {

        operations.push({
            updateOne: {
                filter: {
                    externalId: poi.externalId,
                    source: "opentripmap"
                },

                update: {
                    $setOnInsert: poi
                },

                upsert: true
            }
        });
    }

    const result = await POI.bulkWrite(operations, {
        ordered: false
    });

    return {
        insertedCount: result.upsertedCount || 0,
        skippedCount:
            normalizedPOIs.length - (result.upsertedCount || 0)
    };
};

module.exports = storeDiscoveredPOIs;
