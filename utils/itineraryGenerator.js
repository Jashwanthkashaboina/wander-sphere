
const calculatePreferenceScore = require("./preferenceScorer.js");
const getRoute = require("./getRoute.js");

const normalizeName = (name) => {
    return String(name || "").trim().toLowerCase();
};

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

const generateItinerary = async (
    preference,
    pois,
    hotel,
    startTime,
    endTime,
    remainingBudget,
    allDestinationPOIs = pois
) => {

    if (!preference || !Array.isArray(pois)) {
        throw new Error("Invalid itinerary generation inputs");
    }

    if (
        !Number.isFinite(startTime) ||
        !Number.isFinite(endTime) ||
        startTime >= endTime
    ) {
        throw new Error("Invalid itinerary time range");
    }

    if (
        !Number.isFinite(remainingBudget) ||
        remainingBudget < 0
    ) {
        throw new Error("Invalid remaining budget");
    }

    if (!Array.isArray(allDestinationPOIs)) {
        throw new Error("Invalid destination POIs");
    }

    let itinerary = [];
    let currentTime = startTime;
    let currentBudget = remainingBudget;

    let previousPOI = null;
    let hotelCoordinates = null;

    // Start from hotel if hotel is available.
    if (hotel) {

        hotelCoordinates = hotel.geometry?.coordinates;

        if (!isValidCoordinates(hotelCoordinates)) {
            throw new Error("Invalid hotel coordinates");
        }

        previousPOI = {
            location: {
                longitude: hotelCoordinates[0],
                latitude: hotelCoordinates[1]
            }
        };
    }

    // Prepare requested must-visit places.
    const requestedMustVisits = [
        ...new Set(
            (preference.mustVisitPlaces || [])
                .map(normalizeName)
                .filter(Boolean)
        )
    ];

    // Store reasons for POIs that could not be scheduled.
    const rejectionReasons = new Map();

    // Remove invalid POIs before preference-based sorting.
    const sortedPOIs = pois.filter(
        poi => poi && normalizeName(poi.name)
    );

    // Sort valid POIs by preference score.
    sortedPOIs.sort((a, b) => {
        return calculatePreferenceScore(preference, b)
            - calculatePreferenceScore(preference, a);
    });

    for (const poi of sortedPOIs) {

        const normalizedPOIName = normalizeName(poi.name);

        const coordinates = [
            poi.location?.longitude,
            poi.location?.latitude
        ];

        if (!isValidCoordinates(coordinates)) {

            rejectionReasons.set(
                normalizedPOIName,
                "Invalid POI coordinates"
            );

            continue;
        }

        const visitDuration = Number(poi.visitDuration);
        const entryCost = Number(poi.entryCost ?? 0);

        if (
            !Number.isFinite(visitDuration) ||
            visitDuration <= 0 ||
            !Number.isFinite(entryCost) ||
            entryCost < 0
        ) {

            rejectionReasons.set(
                normalizedPOIName,
                "Invalid POI duration or cost"
            );

            continue;
        }

        const score = calculatePreferenceScore(
            preference,
            poi
        );

        let travelTime = 0;

        // Calculate travel time from previous location.
        if (previousPOI) {

            const start = [
                previousPOI.location.longitude,
                previousPOI.location.latitude
            ];

            try {

                const route = await getRoute(start, coordinates);

                travelTime = Number(route.duration);

                if (
                    !Number.isFinite(travelTime) ||
                    travelTime < 0
                ) {
                    throw new Error("Invalid route duration");
                }

            } catch (error) {

                rejectionReasons.set(
                    normalizedPOIName,
                    "Route unavailable"
                );

                continue;
            }
        }

        // Activity starts only after reaching the POI.
        const poiStartTime = currentTime + travelTime;

        // Activity duration is calculated separately from travel time.
        const poiEndTime = poiStartTime + visitDuration;

        // Check available time.
        if (poiEndTime > endTime) {

            rejectionReasons.set(
                normalizedPOIName,
                "Time constraint"
            );

            continue;
        }

        // Check activity budget.
        if (entryCost > currentBudget) {

            rejectionReasons.set(
                normalizedPOIName,
                "Budget constraint"
            );

            continue;
        }

        // Check return journey to hotel.
        if (hotel) {

            let returnTravelTime;

            try {

                const returnRoute = await getRoute(
                    coordinates,
                    hotelCoordinates
                );

                returnTravelTime = Number(returnRoute.duration);

                if (
                    !Number.isFinite(returnTravelTime) ||
                    returnTravelTime < 0
                ) {
                    throw new Error("Invalid return route duration");
                }

            } catch (error) {

                rejectionReasons.set(
                    normalizedPOIName,
                    "Return route unavailable"
                );

                continue;
            }

            const hotelArrivalTime =
                poiEndTime + returnTravelTime;

            if (hotelArrivalTime > endTime) {

                rejectionReasons.set(
                    normalizedPOIName,
                    "Return journey constraint"
                );

                continue;
            }
        }

        // Accept POI.
        itinerary.push({
            poi: poi.name,
            score,
            startTime: poiStartTime,
            endTime: poiEndTime,
            travelTime,
            visitDuration
        });

        // Update current state.
        currentTime = poiEndTime;
        currentBudget -= entryCost;

        // Current POI becomes previous location.
        previousPOI = poi;
    }

    // Build must-visit report.
    const scheduledNames = new Set(
        itinerary.map(item => normalizeName(item.poi))
    );

    const mustVisitReport = {
        included: [],
        unavailable: [],
        unplanned: []
    };

    for (const requestedName of requestedMustVisits) {

        const matchingPOI = allDestinationPOIs.find(
            poi => normalizeName(poi?.name) === requestedName
        );

        if (!matchingPOI) {

            mustVisitReport.unavailable.push(requestedName);

            continue;
        }

        if (scheduledNames.has(requestedName)) {

            mustVisitReport.included.push(matchingPOI.name);

            continue;
        }

        mustVisitReport.unplanned.push({
            name: matchingPOI.name,
            reason: rejectionReasons.get(requestedName)
                || "Could not be scheduled"
        });
    }

    // Preserve the existing array return structure.
    itinerary.mustVisitReport = mustVisitReport;

    return itinerary;
};

module.exports = generateItinerary;
