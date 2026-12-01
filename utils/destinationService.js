
const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");

const getGeocodingClient = () => {
    if (!process.env.MAP_TOKEN) {
        throw new Error("Mapbox API token is missing");
    }

    return mbxGeocoding({
        accessToken: process.env.MAP_TOKEN
    });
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
            types: ["place", "locality"],
            limit: 5
        })
        .send();

    const features = response.body?.features || [];

    const validFeature = features.find(feature => {

        const countryContext = feature.context?.find(
            item => item.id.startsWith("country.")
        );

        return (
            feature.text &&
            countryContext?.text?.toLowerCase() === "india" &&
            Array.isArray(feature.geometry?.coordinates) &&
            feature.geometry.coordinates.length === 2
        );
    });

    if (!validFeature) {
        return null;
    }

    return validFeature.text.trim();
};

module.exports = resolveIndianDestination;
