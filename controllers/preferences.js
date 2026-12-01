
const Preference = require("../models/preference.js");

const allowedBudgetLevels = ["low", "medium", "high"];
const allowedTravelPaces = ["relaxed", "moderate", "packed"];

const getPreferenceData = (body) => {
    const {
        interests = [],
        budgetLevel,
        travelPace,
        preferredActivities = [],
        mustVisitPlaces = []
    } = body;

    if (!Array.isArray(interests) ||
        !Array.isArray(preferredActivities) ||
        !Array.isArray(mustVisitPlaces)) {
        const error = new Error("Preference fields must be arrays");
        error.status = 400;
        throw error;
    }

    if (!allowedBudgetLevels.includes(budgetLevel)) {
        const error = new Error("Invalid budget level");
        error.status = 400;
        throw error;
    }

    if (!allowedTravelPaces.includes(travelPace)) {
        const error = new Error("Invalid travel pace");
        error.status = 400;
        throw error;
    }

    const cleanArray = (arr) =>
        arr.map(value => {
            if (typeof value !== "string") {
                const error = new Error("Preference values must be strings");
                error.status = 400;
                throw error;
            }

            return value.trim();
        }).filter(Boolean);

    return {
        interests: cleanArray(interests),
        budgetLevel,
        travelPace,
        preferredActivities: cleanArray(preferredActivities),
        mustVisitPlaces: cleanArray(mustVisitPlaces)
    };
};

const handlePreferenceError = (err, res) => {
    console.error("Preference Error:", err);

    if (err.status === 400 ||
        err.name === "ValidationError" ||
        err.name === "CastError") {
        return res.status(400).json({
            message: err.message || "Invalid preference data"
        });
    }

    if (err.code === 11000) {
        return res.status(409).json({
            message: "Preferences already exist. Please try again."
        });
    }

    return res.status(500).json({
        message: "Unable to process preferences"
    });
};


// Create preferences
module.exports.createPreference = async (req, res) => {
    try {
        const preferenceData = getPreferenceData(req.body);

        const preference = await Preference.findOneAndUpdate(
            { userId: req.user._id },
            {
                $set: preferenceData,
                $setOnInsert: { userId: req.user._id }
            },
            {
                new: true,
                upsert: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        );

        return res.status(200).json({
            message: "Preferences saved successfully",
            preference
        });

    } catch (err) {
        return handlePreferenceError(err, res);
    }
};


// Get preferences
module.exports.getPreference = async (req, res) => {
    try {
        const preference = await Preference.findOne({
            userId: req.user._id
        });

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        return res.status(200).json(preference);

    } catch (err) {
        return handlePreferenceError(err, res);
    }
};


// Update preferences
module.exports.updatePreference = async (req, res) => {
    try {
        const preferenceData = getPreferenceData(req.body);

        const preference = await Preference.findOneAndUpdate(
            { userId: req.user._id },
            { $set: preferenceData },
            {
                new: true,
                runValidators: true
            }
        );

        if (!preference) {
            return res.status(404).json({
                message: "Preferences not found"
            });
        }

        return res.status(200).json({
            message: "Preferences updated successfully",
            preference
        });

    } catch (err) {
        return handlePreferenceError(err, res);
    }
};
