
const calculatePlanStability = (
    originalActivities,
    newActivities
) => {

    if (
        !Array.isArray(originalActivities) ||
        !Array.isArray(newActivities) ||
        originalActivities.length === 0
    ) {
        return 0;
    }

    const originalPOIs = originalActivities
        .map(activity => activity?.poiId?.toString())
        .filter(Boolean);

    const newPOIs = new Set(
        newActivities
            .map(activity => activity?.poiId?.toString())
            .filter(Boolean)
    );

    if (originalPOIs.length === 0) {
        return 0;
    }

    let unchangedActivities = 0;

    for (const poiId of originalPOIs) {

        if (newPOIs.has(poiId)) {
            unchangedActivities++;
        }
    }

    return (
        unchangedActivities /
        originalPOIs.length
    );
};

module.exports = calculatePlanStability;
