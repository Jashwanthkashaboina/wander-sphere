
const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");

const getGeocodingClient = () => {
    if (!process.env.MAP_TOKEN) {
        throw new Error("Mapbox API token is missing");
    }

    return mbxGeocoding({
        accessToken: process.env.MAP_TOKEN
    });
};

const normalizeText = (value) => {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
};

const resolveIndianDestination = async (destination) => {
    if (
        typeof destination !== "string" ||
        destination.trim().length < 2 ||
        destination.trim().length > 100 ||
        !/^[\p{L}\p{N}\s,.'()-]+$/u.test(destination.trim())
    ) {
        return null;
    }

    const geocodingClient = getGeocodingClient();

    const response = await geocodingClient
        .forwardGeocode({
            query: destination.trim(),
            countries: ["in"],
            types: ["place", "locality", "region"],
            limit: 5
        })
        .send();

    const features = response.body?.features || [];

    const requestedName = normalizeText(
        destination.split(",")[0]
    );

    const validFeature = features.find(feature => {
        const countryContext = feature.context?.find(item =>
            item.id.startsWith("country.")
        );

        const coordinates = feature.geometry?.coordinates;

        return (
            normalizeText(feature.text) === requestedName &&
            countryContext?.text?.toLowerCase() === "india" &&
            ["place", "locality", "region"].some(type =>
                feature.place_type?.includes(type)
            ) &&
            Array.isArray(coordinates) &&
            coordinates.length === 2 &&
            Number.isFinite(coordinates[0]) &&
            Number.isFinite(coordinates[1])
        );
    });

    if (!validFeature) {
        return null;
    }

    const [longitude, latitude] =
        validFeature.geometry.coordinates;

    return {
        name: validFeature.text.trim(),
        latitude,
        longitude
    };
};

module.exports = resolveIndianDestination;
