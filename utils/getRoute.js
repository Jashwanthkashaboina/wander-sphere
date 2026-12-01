
const axios = require("axios");

const getRoute = async (start, end) => {

    if (!process.env.MAP_TOKEN) {
        throw new Error("Mapbox API token is missing");
    }

    const isValidCoordinates = (coordinates) => {
        return (
            Array.isArray(coordinates) &&
            coordinates.length === 2 &&
            Number.isFinite(coordinates[0]) &&
            Number.isFinite(coordinates[1]) &&
            coordinates[0] >= -180 &&
            coordinates[0] <= 180 &&
            coordinates[1] >= -90 &&
            coordinates[1] <= 90
        );
    };

    if (!isValidCoordinates(start) || !isValidCoordinates(end)) {
        throw new Error("Invalid route coordinates");
    }

    const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${start[0]},${start[1]};${end[0]},${end[1]}`;

    try {

        const response = await axios.get(url, {
            params: {
                access_token: process.env.MAP_TOKEN,
                geometries: "geojson"
            },
            timeout: 8000
        });

        const route = response.data?.routes?.[0];

        if (
            !route ||
            !Number.isFinite(route.distance) ||
            !Number.isFinite(route.duration)
        ) {
            throw new Error("No valid route found");
        }

        return {
            distance: (route.distance / 1000).toFixed(2),
            duration: Math.round(route.duration / 60)
        };

    } catch (error) {

        console.error("Mapbox Route API Error:", error.message);

        throw new Error("Unable to fetch route information", {
            cause: error
        });
    }
};

module.exports = getRoute;
