
const BASE_URL = "https://api.opentripmap.com/0.1/en/places";

const getApiKey = () => {
    const apiKey = process.env.OPENTRIPMAP_API_KEY;

    if (!apiKey) {
        throw new Error("OpenTripMap API key is missing");
    }

    return apiKey;
};

// Discover attractions around coordinates already verified by Mapbox.
const getNearbyPOIs = async (latitude, longitude) => {
    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw new Error("Invalid destination coordinates");
    }

    const params = new URLSearchParams({
        radius: "15000",
        lat: String(latitude),
        lon: String(longitude),
        rate: "2",
        limit: "100",
        format: "json",
        apikey: getApiKey()
    });

    const startTime = performance.now();

    const response = await fetch(`${BASE_URL}/radius?${params}`);

    const endTime = performance.now();

    const apiResponseTime = (endTime - startTime).toFixed(2);

    console.log(`OpenTripMap API Response Time: ${apiResponseTime} ms`);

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
    getNearbyPOIs
};
