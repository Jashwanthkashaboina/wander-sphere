const axios = require("axios");

const weatherCache = new Map();
const CACHE_DURATION = 10 * 60 * 1000; // 10 minutes

const getWeather = async (latitude, longitude) => {
    if (!process.env.OPENWEATHER_API_KEY) {
        throw new Error("OpenWeather API key is missing");
    }

    const cacheKey = `${latitude},${longitude}`;

    const cachedWeather = weatherCache.get(cacheKey);

    if (cachedWeather && Date.now() - cachedWeather.timestamp < CACHE_DURATION) {
        return cachedWeather.data;
    }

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

        const weatherData = {
            temperature: response.data.main.temp,
            condition: response.data.weather[0].main,
            description: response.data.weather[0].description,
            rain: response.data.rain || null
        };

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

        throw new Error("Unable to fetch weather information");
    }
};

module.exports = getWeather;
