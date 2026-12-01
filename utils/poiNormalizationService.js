
// utils/poiNormalizationService.js

// Map OpenTripMap kinds to categories supported by WanderSphere.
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
        kinds: [
            "zoos",
            "aquariums",
            "wildlife"
        ]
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
        kinds: [
            "shops",
            "markets"
        ]
    },
    {
        category: "food",
        kinds: [
            "foods",
            "restaurants"
        ]
    }
];

// Estimate visit duration based on the mapped category.
// These are planning estimates, not official attraction timings.
const VISIT_DURATIONS = {
    history: 90,
    nature: 60,
    wildlife: 120,
    spiritual: 60,
    culture: 75,
    shopping: 60,
    food: 60
};

// Infer indoor/outdoor only when the kind gives a reasonable indication.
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

// Convert OpenTripMap kinds into an array.
const getKinds = (kinds) => {
    if (typeof kinds !== "string") {
        return [];
    }

    return kinds
        .split(",")
        .map(kind => kind.trim().toLowerCase())
        .filter(Boolean);
};

// Find the best matching WanderSphere category.
const getCategory = (kinds) => {

    for (const mapping of CATEGORY_MAPPINGS) {

        const matched = kinds.some(kind =>
            mapping.kinds.includes(kind)
        );

        if (matched) {
            return mapping.category;
        }
    }

    return null;
};

// Infer whether the attraction is indoor or outdoor.
const getIndoorOutdoor = (kinds) => {

    if (kinds.some(kind => INDOOR_KINDS.includes(kind))) {
        return "indoor";
    }

    if (kinds.some(kind => OUTDOOR_KINDS.includes(kind))) {
        return "outdoor";
    }

    return undefined;
};

// Normalize one OpenTripMap POI.
const normalizeOpenTripMapPOI = (poi, destination) => {

    if (!poi || typeof poi !== "object") {
        return null;
    }

    const name = String(poi.name || "").trim();
    const externalId = String(poi.xid || "").trim();

    const latitude = Number(poi.point?.lat);
    const longitude = Number(poi.point?.lon);

    const normalizedDestination = String(destination || "").trim();

    // Validate required fields.
    if (
        !name ||
        !externalId ||
        !normalizedDestination ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        return null;
    }

    const kinds = getKinds(poi.kinds);

    const category = getCategory(kinds);

    // Ignore POIs whose categories cannot be mapped reliably.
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

        // No verified ticket-price data is available here.
        entryCost: 0,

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
