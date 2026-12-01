
const BASE_URL = "https://api.opentripmap.com/0.1/en/places";

const getApiKey = () => {
    const apiKey = process.env.OPENTRIPMAP_API_KEY;

    if (!apiKey) {
        throw new Error("OpenTripMap API key is missing");
    }

    return apiKey;
};

// 1. Get destination coordinates
const getDestinationCoordinates = async (destination) => {

    const params = new URLSearchParams({
        name: destination,
        country: "IN",
        apikey: getApiKey()
    });

    const response = await fetch(
        `${BASE_URL}/geoname?${params}`
    );

    if (!response.ok) {
        throw new Error(
            `Destination lookup failed: HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (
        data.country !== "IN" ||
        !Number.isFinite(data.lat) ||
        !Number.isFinite(data.lon) ||
        data.lat < -90 || data.lat > 90 ||
        data.lon < -180 || data.lon > 180
    ) {
        throw new Error("Invalid Indian destination coordinates");
    }

    return {
        name: data.name,
        latitude: data.lat,
        longitude: data.lon
    };
};


// 2. Discover nearby tourist attractions
const getNearbyPOIs = async (latitude, longitude) => {

    const params = new URLSearchParams({
        radius: "15000",
        lat: String(latitude),
        lon: String(longitude),
        rate: "2",
        limit: "100",
        format: "json",
        apikey: getApiKey()
    });

    const response = await fetch(
        `${BASE_URL}/radius?${params}`
    );

    if (!response.ok) {
        throw new Error(
            `POI discovery failed: HTTP ${response.status}`
        );
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
        throw new Error("Invalid POI response from OpenTripMap");
    }

    return data;
};


module.exports = {
    getDestinationCoordinates,
    getNearbyPOIs
};
