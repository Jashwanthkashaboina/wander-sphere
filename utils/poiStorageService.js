
const POI = require("../models/poi.js");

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
            poi.location.latitude >= -90 &&
            poi.location.latitude <= 90 &&
            poi.location.longitude >= -180 &&
            poi.location.longitude <= 180 &&
            Number.isFinite(poi.visitDuration) &&
            poi.visitDuration > 0 &&
            Number.isFinite(poi.entryCost) &&
            poi.entryCost >= 0
        );
    });

    const uniquePOIs = new Map();

    for (const poi of validPOIs) {
        uniquePOIs.set(poi.externalId, poi);
    }

    const operations = [];

    for (const poi of uniquePOIs.values()) {
        operations.push({
            updateOne: {
                filter: {
                    externalId: poi.externalId
                },
                update: {
                    $setOnInsert: poi
                },
                upsert: true
            }
        });
    }

    if (operations.length === 0) {
        return {
            insertedCount: 0,
            skippedCount: normalizedPOIs.length
        };
    }

    const result = await POI.bulkWrite(operations, {
        ordered: false
    });

    const insertedCount = result.upsertedCount || 0;

    return {
        insertedCount,
        skippedCount: normalizedPOIs.length - insertedCount
    };
};

module.exports = storeDiscoveredPOIs;
