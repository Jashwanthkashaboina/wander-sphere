
const normalizeValue = (value) => {
    return String(value || "").trim().toLowerCase();
};

function calculatePreferenceScore(preference, poi) {

    let score = 0;

    const interests = (preference.interests || [])
        .map(normalizeValue);

    const preferredActivities = (preference.preferredActivities || [])
        .map(normalizeValue);

    const mustVisitPlaces = (preference.mustVisitPlaces || [])
        .map(normalizeValue);

    const category = normalizeValue(poi.category);
    const name = normalizeValue(poi.name);

    // Interest matches POI category
    if (interests.includes(category)) {
        score += 5;
    }

    // Preferred activity matches POI category
    if (preferredActivities.includes(category)) {
        score += 3;
    }

    // Must-visit place
    if (mustVisitPlaces.includes(name)) {
        score += 10;
    }

    return score;
}

module.exports = calculatePreferenceScore;
