
const POI = require("../models/poi.js");

const {
    getDestinationCoordinates,
    getNearbyPOIs
} = require("./poiDiscoveryService.js");

const normalizeOpenTripMapPOI =
    require("./poiNormalizationService.js");

const storeDiscoveredPOIs =
    require("./poiStorageService.js");

// Find POIs using a case-insensitive destination match.
const findPOIsByDestination = async (destination) => {

    const escapedDestination = String(destination || "").trim().replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    if (!escapedDestination) {
        return [];
    }

    return POI.find({
        destination: {
            $regex: `^${escapedDestination}$`,
            $options: "i"
        }
    });
};

// Get existing POIs or discover and store new ones.
const getOrDiscoverDestinationPOIs = async (destination) => {

    const normalizedDestination = String(destination || "").trim();

    if (!normalizedDestination) {
        throw new Error("Destination is required for POI discovery");
    }

    // Step 1: Check whether this destination already has POIs.
    let existingPOIs = await findPOIsByDestination(
        normalizedDestination
    );

    if (existingPOIs.length > 0) {
        console.log(
            `Using ${existingPOIs.length} existing POIs for ${normalizedDestination}`
        );

        return existingPOIs;
    }

    console.log(
        `No existing POIs found for ${normalizedDestination}. Starting discovery...`
    );

    // Step 2: Resolve destination coordinates.
    const location = await getDestinationCoordinates(
        normalizedDestination
    );

    // Use the canonical destination name returned by OpenTripMap.
    const canonicalDestination = location.name.trim();

    // Check again using the canonical destination name.
    existingPOIs = await findPOIsByDestination(
        canonicalDestination
    );

    if (existingPOIs.length > 0) {
        return existingPOIs;
    }

    // Step 3: Discover nearby attractions.
    const discoveredPOIs = await getNearbyPOIs(
        location.latitude,
        location.longitude
    );

    if (discoveredPOIs.length === 0) {
        throw new Error(
            `No attractions found for ${canonicalDestination}`
        );
    }

    // Step 4: Normalize the provider response.
    const normalizedPOIs = discoveredPOIs
        .map(poi =>
            normalizeOpenTripMapPOI(poi, canonicalDestination)
        )
        .filter(Boolean);

    if (normalizedPOIs.length === 0) {
        throw new Error(
            `No valid attractions could be processed for ${canonicalDestination}`
        );
    }

    // Step 5: Store eligible POIs in MongoDB.
    const storageResult = await storeDiscoveredPOIs(
        normalizedPOIs
    );

    console.log("POI discovery completed:", {
        destination: canonicalDestination,
        discovered: discoveredPOIs.length,
        normalized: normalizedPOIs.length,
        inserted: storageResult.insertedCount,
        skipped: storageResult.skippedCount
    });

    // Step 6: Return the destination's POIs from MongoDB.
    const savedPOIs = await findPOIsByDestination(
        canonicalDestination
    );

    if (savedPOIs.length === 0) {
        throw new Error(
            `POIs could not be loaded for ${canonicalDestination}`
        );
    }

    return savedPOIs;
};

module.exports = getOrDiscoverDestinationPOIs;
