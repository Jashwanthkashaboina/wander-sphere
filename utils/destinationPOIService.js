
const POI = require("../models/poi.js");

const {
    getNearbyPOIs
} = require("./poiDiscoveryService.js");

const normalizeOpenTripMapPOI =
    require("./poiNormalizationService.js");

const storeDiscoveredPOIs =
    require("./poiStorageService.js");

const MAX_POI_DISTANCE_KM = 15;

const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const toRadians = degree => degree * Math.PI / 180;

    const dLat = toRadians(lat2 - lat1);
    const dLon = toRadians(lon2 - lon1);

    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRadians(lat1)) *
        Math.cos(toRadians(lat2)) *
        Math.sin(dLon / 2) ** 2;

    return 6371 * 2 * Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
    );
};

const isNearDestination = (poi, destinationLocation) => {
    const latitude = Number(poi.location?.latitude);
    const longitude = Number(poi.location?.longitude);

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return false;
    }

    const distance = calculateDistance(
        destinationLocation.latitude,
        destinationLocation.longitude,
        latitude,
        longitude
    );

    return distance <= MAX_POI_DISTANCE_KM;
};

const findPOIsByDestination = async (
    destination,
    destinationLocation
) => {
    const escapedDestination = String(destination || "").trim().replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    if (!escapedDestination) {
        return [];
    }

    const matchingPOIs = await POI.find({
        destination: {
            $regex: `^${escapedDestination}$`,
            $options: "i"
        }
    });

    return matchingPOIs.filter(poi =>
        isNearDestination(poi, destinationLocation)
    );
};

const getOrDiscoverDestinationPOIs = async (
    destination,
    destinationLocation
) => {
    const normalizedDestination = String(destination || "").trim();

    const latitude = Number(destinationLocation?.latitude);
    const longitude = Number(destinationLocation?.longitude);

    if (!normalizedDestination) {
        throw new Error("Destination is required for POI discovery");
    }

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw new Error(
            "Verified destination coordinates are required for POI discovery"
        );
    }

    const verifiedLocation = {
        latitude,
        longitude
    };

    // Reuse only existing POIs that are geographically valid.
    const existingPOIs = await findPOIsByDestination(
        normalizedDestination,
        verifiedLocation
    );

    if (existingPOIs.length > 0) {
        console.log(
            `Using ${existingPOIs.length} geographically verified POIs for ${normalizedDestination}`
        );

        return existingPOIs;
    }

    console.log(
        `No geographically valid POIs found for ${normalizedDestination}. Starting discovery...`
    );

    // Discover using Mapbox coordinates. No destination-name geocoding here.
    const discoveredPOIs = await getNearbyPOIs(
        latitude,
        longitude
    );

    if (discoveredPOIs.length === 0) {
        throw new Error(
            `No attractions found for ${normalizedDestination}`
        );
    }

    const normalizedPOIs = discoveredPOIs
        .map(poi =>
            normalizeOpenTripMapPOI(
                poi,
                normalizedDestination,
                verifiedLocation
            )
        )
        .filter(Boolean);

    if (normalizedPOIs.length === 0) {
        throw new Error(
            `No geographically valid attractions found for ${normalizedDestination}`
        );
    }

    const storageResult = await storeDiscoveredPOIs(
        normalizedPOIs
    );

    console.log("POI discovery completed:", {
        destination: normalizedDestination,
        discovered: discoveredPOIs.length,
        geographicallyValidated: normalizedPOIs.length,
        inserted: storageResult.insertedCount,
        skipped: storageResult.skippedCount
    });

    // Fetch again and validate coordinates before returning.
    const savedPOIs = await findPOIsByDestination(
        normalizedDestination,
        verifiedLocation
    );

    if (savedPOIs.length === 0) {
        throw new Error(
            `No saved, geographically valid POIs found for ${normalizedDestination}`
        );
    }

    return savedPOIs;
};

module.exports = getOrDiscoverDestinationPOIs;
