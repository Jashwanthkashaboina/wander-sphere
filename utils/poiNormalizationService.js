
const CATEGORY_MAPPINGS = [
    {
        category: "history",
        kinds: [
            "historic",
            "fortifications",
            "museums",
            "archaeology",
            "monuments_and_memorials",
            "historic_architecture"
        ]
    },
    {
        category: "nature",
        kinds: [
            "natural",
            "gardens_and_parks",
            "urban_environment",
            "geological_formations"
        ]
    },
    {
        category: "wildlife",
        kinds: ["zoos", "aquariums", "wildlife"]
    },
    {
        category: "spiritual",
        kinds: [
            "religion",
            "churches",
            "temples",
            "mosques",
            "shrines"
        ]
    },
    {
        category: "culture",
        kinds: [
            "cultural",
            "theatres_and_entertainments",
            "architecture",
            "art_galleries"
        ]
    },
    {
        category: "shopping",
        kinds: ["shops", "markets"]
    },
    {
        category: "food",
        kinds: ["foods", "restaurants"]
    }
];

const VISIT_DURATIONS = {
    history: 90,
    nature: 60,
    wildlife: 120,
    spiritual: 60,
    culture: 75,
    shopping: 60,
    food: 60
};

const INDOOR_KINDS = [
    "museums",
    "aquariums",
    "zoos",
    "art_galleries",
    "theatres_and_entertainments",
    "restaurants",
    "foods"
];

const OUTDOOR_KINDS = [
    "gardens_and_parks",
    "natural",
    "fortifications",
    "geological_formations"
];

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

const getKinds = (kinds) => {
    if (typeof kinds !== "string") {
        return [];
    }

    return kinds
        .split(",")
        .map(kind => kind.trim().toLowerCase())
        .filter(Boolean);
};

const getCategory = (kinds) => {
    for (const mapping of CATEGORY_MAPPINGS) {
        if (kinds.some(kind => mapping.kinds.includes(kind))) {
            return mapping.category;
        }
    }

    return null;
};

const getIndoorOutdoor = (kinds) => {
    if (kinds.some(kind => INDOOR_KINDS.includes(kind))) {
        return "indoor";
    }

    if (kinds.some(kind => OUTDOOR_KINDS.includes(kind))) {
        return "outdoor";
    }

    return undefined;
};

// Normalize only POIs geographically close to the verified destination.
const normalizeOpenTripMapPOI = (
    poi,
    destination,
    destinationLocation
) => {
    if (!poi || typeof poi !== "object") {
        return null;
    }

    const name = String(poi.name || "").trim();
    const externalId = String(poi.xid || "").trim();

    const latitude = Number(poi.point?.lat);
    const longitude = Number(poi.point?.lon);

    const normalizedDestination = String(destination || "").trim();

    const destinationLatitude = Number(
        destinationLocation?.latitude
    );

    const destinationLongitude = Number(
        destinationLocation?.longitude
    );

    if (
        !name ||
        !externalId ||
        !normalizedDestination ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180 ||
        !Number.isFinite(destinationLatitude) ||
        !Number.isFinite(destinationLongitude)
    ) {
        return null;
    }

    const distance = calculateDistance(
        destinationLatitude,
        destinationLongitude,
        latitude,
        longitude
    );

    if (distance > MAX_POI_DISTANCE_KM) {
        return null;
    }

    const kinds = getKinds(poi.kinds);
    const category = getCategory(kinds);

    if (!category) {
        return null;
    }

    const normalizedPOI = {
        name,
        destination: normalizedDestination,
        category,

        location: {
            latitude,
            longitude
        },

        visitDuration: VISIT_DURATIONS[category],

        // OpenTripMap does not provide verified admission prices.
        entryCost: null,
        costStatus: "unknown",
        costSource: null,
        costSourceUrl: null,
        costVerifiedAt: null,

        source: "opentripmap",
        externalId
    };

    const indoorOutdoor = getIndoorOutdoor(kinds);

    if (indoorOutdoor) {
        normalizedPOI.indoorOutdoor = indoorOutdoor;
    }

    return normalizedPOI;
};

module.exports = normalizeOpenTripMapPOI;
