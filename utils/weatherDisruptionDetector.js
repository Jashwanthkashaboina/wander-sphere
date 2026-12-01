
const detectWeatherDisruption = (weather, poi) => {

    // Validate inputs.
    if (!weather || !poi) {
        return false;
    }

    if (typeof weather.condition !== "string") {
        return false;
    }

    // Indoor activities are not affected by these weather rules.
    if (
        String(poi.indoorOutdoor || "").trim().toLowerCase() === "indoor"
    ) {
        return false;
    }

    const condition = weather.condition.trim().toLowerCase();

    // Detect severe weather conditions.
    if (
        condition === "thunderstorm" ||
        condition === "heavy rain"
    ) {
        return true;
    }

    return false;
};

module.exports = detectWeatherDisruption;
