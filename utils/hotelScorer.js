
const getRoute = require("./getRoute.js");

const calculateHotelScore = async (
    hotel,
    trip,
    itinerary
) => {

    let score = 0;

    // =========================
    // 1. Input Validation
    // =========================

    if (!hotel || !trip || !itinerary || !Array.isArray(itinerary.days)) {
        throw new Error("Invalid hotel scoring inputs");
    }

    const hotelCoordinates = hotel.geometry?.coordinates;

    if (
        !Array.isArray(hotelCoordinates) ||
        hotelCoordinates.length !== 2 ||
        !Number.isFinite(hotelCoordinates[0]) ||
        !Number.isFinite(hotelCoordinates[1]) ||
        hotelCoordinates[0] < -180 ||
        hotelCoordinates[0] > 180 ||
        hotelCoordinates[1] < -90 ||
        hotelCoordinates[1] > 90
    ) {
        throw new Error("Invalid hotel coordinates");
    }

    const hotelPrice = Number(hotel.price);
    const totalBudget = Number(trip.totalBudget);

    if (
        !Number.isFinite(hotelPrice) ||
        hotelPrice < 0 ||
        !Number.isFinite(totalBudget) ||
        totalBudget < 0
    ) {
        throw new Error("Invalid hotel price or trip budget");
    }

    // =========================
    // 2. Budget Suitability
    // =========================

    const startDate = new Date(trip.startDate);
    const endDate = new Date(trip.endDate);

    if (
        !Number.isFinite(startDate.getTime()) ||
        !Number.isFinite(endDate.getTime()) ||
        endDate <= startDate
    ) {
        throw new Error("Invalid trip dates");
    }

    const nights = Math.ceil(
        (endDate - startDate) /
        (1000 * 60 * 60 * 24)
    );

    const hotelCost = hotelPrice * nights;

    const remainingBudget = totalBudget - hotelCost;

    if (remainingBudget < 0) {
        return -1;
    }

    let budgetScore = 0;

    if (totalBudget > 0) {
        budgetScore =
            (remainingBudget / totalBudget) * 40;
    } else if (hotelCost === 0) {
        budgetScore = 40;
    } else {
        return -1;
    }

    score += budgetScore;

    // =========================
    // 3. Location Suitability
    // =========================

    let totalTravelTime = 0;
    let poiCount = 0;

    for (const day of itinerary.days) {

        for (const activity of day.activities || []) {

            const poi = activity.poiId;

            if (
                !poi ||
                !Number.isFinite(poi.location?.longitude) ||
                !Number.isFinite(poi.location?.latitude) ||
                poi.location.longitude < -180 ||
                poi.location.longitude > 180 ||
                poi.location.latitude < -90 ||
                poi.location.latitude > 90
            ) {
                throw new Error(
                    "Invalid POI data in itinerary"
                );
            }

            const poiCoordinates = [
                poi.location.longitude,
                poi.location.latitude
            ];

            const route = await getRoute(
                hotelCoordinates,
                poiCoordinates
            );

            const travelTime = Number(route.duration);

            if (
                !Number.isFinite(travelTime) ||
                travelTime < 0
            ) {
                throw new Error("Invalid route travel time");
            }

            totalTravelTime += travelTime;
            poiCount++;
        }
    }

    let averageTravelTime = 0;
    let locationScore = 0;

    if (poiCount > 0) {

        averageTravelTime =
            totalTravelTime / poiCount;

        /*
         * Lower travel time = better hotel.
         * Maximum location score = 40.
         */

        locationScore = Math.max(
            0,
            40 - averageTravelTime
        );
    }

    score += locationScore;

    // =========================
    // 4. Trip Feasibility
    // =========================

    if (remainingBudget > 0) {
        score += 20;
    }

    return {
        score: Number(score.toFixed(2)),
        averageTravelTime: Number(
            averageTravelTime.toFixed(2)
        ),
        affordable: true
    };
};

module.exports = calculateHotelScore;
