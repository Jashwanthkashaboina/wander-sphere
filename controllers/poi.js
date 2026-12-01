
const mongoose = require("mongoose");
const POI = require("../models/poi.js");
const getRoute = require("../utils/getRoute.js");

module.exports.getPOI = async (req, res) => {
    try {
        const { id, destinationId } = req.params;

        // Validate POI IDs
        if (
            !mongoose.isValidObjectId(id) ||
            !mongoose.isValidObjectId(destinationId)
        ) {
            return res.status(400).json({
                message: "Invalid POI ID"
            });
        }

        // Fetch both POIs
        const startPOI = await POI.findById(id);
        const destinationPOI = await POI.findById(destinationId);

        if (!startPOI || !destinationPOI) {
            return res.status(404).json({
                message: "POI not found"
            });
        }

        // Validate coordinates
        const hasValidCoordinates = (poi) => {
            const latitude = poi.location?.latitude;
            const longitude = poi.location?.longitude;

            return (
                Number.isFinite(latitude) &&
                Number.isFinite(longitude) &&
                latitude >= -90 &&
                latitude <= 90 &&
                longitude >= -180 &&
                longitude <= 180
            );
        };

        if (
            !hasValidCoordinates(startPOI) ||
            !hasValidCoordinates(destinationPOI)
        ) {
            return res.status(422).json({
                message: "Coordinates are missing or invalid for one or both POIs"
            });
        }

        // Mapbox expects [longitude, latitude]
        const start = [
            startPOI.location.longitude,
            startPOI.location.latitude
        ];

        const end = [
            destinationPOI.location.longitude,
            destinationPOI.location.latitude
        ];

        const route = await getRoute(start, end);

        return res.status(200).json({
            from: startPOI.name,
            to: destinationPOI.name,
            distance: route.distance,
            duration: route.duration
        });

    } catch (err) {
        console.error("POI Routing Error:", err);

        return res.status(502).json({
            message: "Unable to calculate route. Please try again later."
        });
    }
};
