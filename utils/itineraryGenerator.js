
const calculatePreferenceScore = require("./preferenceScorer.js");
const getRoute = require("./getRoute.js");

const normalizeName = (name) => {
    return String(name || "").trim().toLowerCase();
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

    let itinerary = [];

    let currentTime = startTime;

    let currentBudget = remainingBudget;

    // Start from hotel if hotel is available.
    let previousPOI = null;

    if (hotel) {
        previousPOI = {
            location: {
                longitude: hotel.geometry.coordinates[0],
                latitude: hotel.geometry.coordinates[1]
            }
        };
    }

    // Copy the array before sorting to avoid mutating the original.
    const sortedPOIs = [...pois];

    // Highest preference first.
    sortedPOIs.sort((a, b) => {
        return calculatePreferenceScore(preference, b)
             - calculatePreferenceScore(preference, a);
    });

    // Track requested must-visit places.
    const requestedMustVisits = [
        ...new Set(
            (preference.mustVisitPlaces || [])
                .map(normalizeName)
                .filter(Boolean)
        )
    ];

    const rejectionReasons = new Map();

    for (const poi of sortedPOIs) {

        const score = calculatePreferenceScore(
            preference,
            poi
        );

        const normalizedPOIName = normalizeName(poi.name);

        let travelTime = 0;

        // Calculate travel time only if we have a previous location.
        if (previousPOI) {

            const start = [
                previousPOI.location.longitude,
                previousPOI.location.latitude
            ];

            const end = [
                poi.location.longitude,
                poi.location.latitude
            ];

            const route = await getRoute(start, end);

            travelTime = Number(route.duration);
        }

        const poiStartTime = currentTime;

        const poiEndTime =
            currentTime +
            travelTime +
            poi.visitDuration;

        console.log("Checking POI:", poi.name);
        console.log("Travel:", travelTime);
        console.log("Visit:", poi.visitDuration);
        console.log("Start:", poiStartTime);
        console.log("End:", poiEndTime);
        console.log("Budget:", currentBudget);
        console.log("Cost:", poi.entryCost);

        // Check time.
        if (poiEndTime > endTime) {

            console.log("❌ SKIPPED: Time exceeded");

            rejectionReasons.set(
                normalizedPOIName,
                "Time constraint"
            );

            continue;
        }

        // Check budget.
        if (poi.entryCost > currentBudget) {

            console.log("❌ SKIPPED: Budget exceeded");

            rejectionReasons.set(
                normalizedPOIName,
                "Budget constraint"
            );

            continue;
        }

        // Check return journey to hotel.
        if (hotel) {

            const hotelStart = [
                poi.location.longitude,
                poi.location.latitude
            ];

            const hotelEnd = [
                hotel.geometry.coordinates[0],
                hotel.geometry.coordinates[1]
            ];

            const returnRoute = await getRoute(
                hotelStart,
                hotelEnd
            );

            const returnTravelTime =
                Number(returnRoute.duration);

            const hotelArrivalTime =
                poiEndTime +
                returnTravelTime;

            console.log("Return travel:", returnTravelTime);
            console.log("Hotel arrival:", hotelArrivalTime);

            if (hotelArrivalTime > endTime) {

                console.log("❌ SKIPPED: Cannot return to hotel");

                rejectionReasons.set(
                    normalizedPOIName,
                    "Return journey constraint"
                );

                continue;
            }
        }

        console.log("✅ ACCEPTED:", poi.name);

        itinerary.push({
            poi: poi.name,
            score,
            startTime: poiStartTime,
            endTime: poiEndTime,
            travelTime,
            visitDuration: poi.visitDuration
        });

        // Update state.
        currentTime = poiEndTime;

        currentBudget -= poi.entryCost;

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
            poi => normalizeName(poi.name) === requestedName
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

    // Attach the report without changing the array return type.
    itinerary.mustVisitReport = mustVisitReport;

    return itinerary;
};

module.exports = generateItinerary;
