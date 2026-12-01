
const axios = require("axios");

const weatherCache = new Map();

const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_SIZE = 500;

const getWeather = async (latitude, longitude) => {

    // =========================
    // 1. API Key Validation
    // =========================

    if (!process.env.OPENWEATHER_API_KEY) {
        throw new Error("OpenWeather API key is missing");
    }

    // =========================
    // 2. Coordinate Validation
    // =========================

    if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
    ) {
        throw new Error("Invalid weather coordinates");
    }

    // Normalize cache key.
    const cacheKey =
        `${latitude.toFixed(3)},${longitude.toFixed(3)}`;

    // =========================
    // 3. Cache Check
    // =========================

    const cachedWeather = weatherCache.get(cacheKey);

    if (cachedWeather) {

        const isCacheValid =
            Date.now() - cachedWeather.timestamp < CACHE_DURATION;

        if (isCacheValid) {
            return cachedWeather.data;
        }

        // Remove expired entry.
        weatherCache.delete(cacheKey);
    }

    // =========================
    // 4. Fetch Weather
    // =========================

    try {

        const response = await axios.get(
            "https://api.openweathermap.org/data/2.5/weather",
            {
                params: {
                    lat: latitude,
                    lon: longitude,
                    appid: process.env.OPENWEATHER_API_KEY,
                    units: "metric"
                },
                timeout: 8000
            }
        );

        const data = response.data;

        // Validate API response.
        if (
            !Number.isFinite(data?.main?.temp) ||
            typeof data?.weather?.[0]?.main !== "string" ||
            typeof data?.weather?.[0]?.description !== "string"
        ) {
            throw new Error("Invalid weather API response");
        }

        const weatherData = {
            temperature: data.main.temp,
            condition: data.weather[0].main,
            description: data.weather[0].description,
            rain: data.rain || null
        };

        // =========================
        // 5. Update Cache
        // =========================

        // Remove the oldest entry if cache is full.
        if (
            weatherCache.size >= MAX_CACHE_SIZE &&
            !weatherCache.has(cacheKey)
        ) {
            const oldestKey = weatherCache.keys().next().value;

            weatherCache.delete(oldestKey);
        }

        weatherCache.set(cacheKey, {
            data: weatherData,
            timestamp: Date.now()
        });

        return weatherData;

    } catch (error) {

        console.error(
            "Weather API Error:",
            error.response?.data || error.message
        );

        throw new Error(
            "Unable to fetch weather information",
            { cause: error }
        );
    }
};

module.exports = getWeather;
