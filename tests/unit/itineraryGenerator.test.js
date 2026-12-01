
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const calculatePreferenceScore = require("../../utils/preferenceScorer.js");

// Mock getRoute before importing itineraryGenerator.
let routeHandler = async () => ({
    distance: "5.00",
    duration: 10
});

const routePath = require.resolve("../../utils/getRoute.js");

require.cache[routePath] = {
    id: routePath,
    filename: routePath,
    loaded: true,
    exports: async (...args) => routeHandler(...args)
};

const generateItinerary = require("../../utils/itineraryGenerator.js");

beforeEach(() => {
    routeHandler = async () => ({
        distance: "5.00",
        duration: 10
    });
});

// Common test data
const preference = {
    interests: [],
    preferredActivities: [],
    mustVisitPlaces: []
};

const createPOI = (overrides = {}) => ({
    name: "Charminar",
    category: "history",
    location: {
        longitude: 78.4747,
        latitude: 17.3616
    },
    visitDuration: 30,
    entryCost: 20,
    ...overrides
});

const createHotel = () => ({
    geometry: {
        coordinates: [78.4, 17.3]
    }
});

// ==================================================
// 1. INPUT VALIDATION
// ==================================================

test("should reject missing preference", async () => {
    await assert.rejects(
        generateItinerary(
            null, [], null, 600, 700, 100
        ),
        { message: "Invalid itinerary generation inputs" }
    );
});

test("should reject invalid time range", async () => {
    await assert.rejects(
        generateItinerary(
            preference, [], null, 700, 600, 100
        ),
        { message: "Invalid itinerary time range" }
    );
});

test("should reject negative remaining budget", async () => {
    await assert.rejects(
        generateItinerary(
            preference, [], null, 600, 700, -10
        ),
        { message: "Invalid remaining budget" }
    );
});

// ==================================================
// 2. SUCCESSFUL ITINERARY GENERATION
// ==================================================

test("should generate an itinerary for a valid POI", async () => {
    const pois = [createPOI()];

    const itinerary = await generateItinerary(
        preference,
        pois,
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);
    assert.equal(itinerary[0].poi, "Charminar");
    assert.equal(itinerary[0].startTime, 600);
    assert.equal(itinerary[0].endTime, 630);
    assert.equal(itinerary[0].travelTime, 0);
    assert.equal(itinerary[0].visitDuration, 30);
});

// ==================================================
// 3. TIME CONSTRAINT
// ==================================================

test("should reject a POI that exceeds the available time", async () => {
    const pois = [
        createPOI({ visitDuration: 120 })
    ];

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        pois,
        null,
        600,
        650,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.deepEqual(
        itinerary.mustVisitReport.unplanned,
        [{
            name: "Charminar",
            reason: "Time constraint"
        }]
    );
});

// ==================================================
// 4. BUDGET CONSTRAINT
// ==================================================

test("should reject a POI that exceeds the remaining budget", async () => {
    const pois = [
        createPOI({ entryCost: 200 })
    ];

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        pois,
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Budget constraint"
    );
});

// ==================================================
// 5. HOTEL RETURN JOURNEY
// ==================================================

test("should include return travel time to the hotel", async () => {
    let routeCalls = 0;

    routeHandler = async () => {
        routeCalls++;

        return {
            distance: "5.00",
            duration: 10
        };
    };

    const itinerary = await generateItinerary(
        preference,
        [createPOI()],
        createHotel(),
        600,
        650,
        100
    );

    assert.equal(routeCalls, 2);
    assert.equal(itinerary.length, 1);
    assert.equal(itinerary[0].endTime, 640);
});

// ==================================================
// 6. ROUTING FAILURE
// ==================================================

test("should reject a POI when its route is unavailable", async () => {
    routeHandler = async () => {
        throw new Error("Mapbox unavailable");
    };

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Route unavailable"
    );
});




test("should reject a POI when route duration is NaN", async () => {
    routeHandler = async () => ({
        distance: "5.00",
        duration: NaN
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Route unavailable"
    );
});

test("should reject a POI when route duration is negative", async () => {
    routeHandler = async () => ({
        distance: "5.00",
        duration: -10
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Route unavailable"
    );
});



test("should reject a POI when route duration is missing", async () => {
    routeHandler = async () => ({
        distance: "5.00"
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Route unavailable"
    );
});




test("should reject a POI when return route duration is invalid", async () => {
    let routeCallCount = 0;

    routeHandler = async () => {
        routeCallCount++;

        if (routeCallCount === 1) {
            return {
                distance: "5.00",
                duration: 10
            };
        }

        return {
            distance: "5.00",
            duration: NaN
        };
    };

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Return route unavailable"
    );
});


test("should handle missing mustVisitPlaces safely", async () => {
    const testPreference = {
        interests: [],
        preferredActivities: []
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);
    assert.deepEqual(itinerary.mustVisitReport, {
        included: [],
        unavailable: [],
        unplanned: []
    });
});



test("should ignore empty must-visit place names", async () => {
    const testPreference = {
        ...preference,
        mustVisitPlaces: ["", "   ", null, undefined]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);

    assert.deepEqual(itinerary.mustVisitReport, {
        included: [],
        unavailable: [],
        unplanned: []
    });
});

// ==================================================
// 7. MUST-VISIT REPORTING
// ==================================================

test("should report a must-visit place that does not exist", async () => {
    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Golconda Fort"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [],
        null,
        600,
        700,
        100,
        []
    );

    assert.deepEqual(
        itinerary.mustVisitReport.unavailable,
        ["golconda fort"]
    );
});

// ==================================================
// 8. INVALID POI COORDINATES
// ==================================================

test("should reject a POI with invalid coordinates", async () => {
    const poi = createPOI({
        location: {
            longitude: 200,
            latitude: 17.3616
        }
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [poi],
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Invalid POI coordinates"
    );
});

// ==================================================
// 9. INVALID VISIT DURATION
// ==================================================

test("should reject a POI with invalid visit duration", async () => {
    const poi = createPOI({
        visitDuration: -10
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [poi],
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Invalid POI duration or cost"
    );
});

// ==================================================
// 10. INVALID ENTRY COST
// ==================================================

test("should reject a POI with invalid entry cost", async () => {
    const poi = createPOI({
        entryCost: -50
    });

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [poi],
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Invalid POI duration or cost"
    );
});

// ==================================================
// 11. INVALID HOTEL COORDINATES
// ==================================================

test("should reject a hotel with invalid coordinates", async () => {
    const hotel = {
        geometry: {
            coordinates: [200, 17.3]
        }
    };

    await assert.rejects(
        generateItinerary(
            preference,
            [createPOI()],
            hotel,
            600,
            700,
            100
        ),
        { message: "Invalid hotel coordinates" }
    );
});

// ==================================================
// 12. INVALID RETURN ROUTE
// ==================================================

test("should reject a POI when its return route is unavailable", async () => {
    let routeCalls = 0;

    routeHandler = async () => {
        routeCalls++;

        if (routeCalls === 2) {
            throw new Error("Return route unavailable");
        }

        return {
            distance: "5.00",
            duration: 10
        };
    };

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 0);
    assert.equal(routeCalls, 2);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Return route unavailable"
    );
});

// ==================================================
// 13. RETURN JOURNEY TIME CONSTRAINT
// ==================================================

test("should reject a POI when return journey exceeds available time", async () => {
    let routeCalls = 0;

    routeHandler = async () => {
        routeCalls++;

        return {
            distance: "5.00",
            duration: routeCalls === 1 ? 10 : 20
        };
    };

    const testPreference = {
        ...preference,
        mustVisitPlaces: ["Charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        createHotel(),
        600,
        650,
        100
    );

    assert.equal(itinerary.length, 0);

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Return journey constraint"
    );
});

// ==================================================
// 14. MUST-VISIT SUCCESSFULLY INCLUDED
// ==================================================

test("should report a successfully scheduled must-visit place", async () => {
    const testPreference = {
        ...preference,
        mustVisitPlaces: ["charminar"]
    };

    const itinerary = await generateItinerary(
        testPreference,
        [createPOI()],
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);

    assert.deepEqual(
        itinerary.mustVisitReport.included,
        ["Charminar"]
    );

    assert.equal(
        itinerary.mustVisitReport.unavailable.length,
        0
    );

    assert.equal(
        itinerary.mustVisitReport.unplanned.length,
        0
    );
});

// ==================================================
// 15. MULTIPLE POIs AND BUDGET UPDATES
// ==================================================

test("should update remaining budget after scheduling each POI", async () => {
    const pois = [
        createPOI({
            name: "Charminar",
            entryCost: 60
        }),
        createPOI({
            name: "Salar Jung Museum",
            entryCost: 60
        })
    ];

    const testPreference = {
        ...preference,
        mustVisitPlaces: [
            "Charminar",
            "Salar Jung Museum"
        ]
    };

    const itinerary = await generateItinerary(
        testPreference,
        pois,
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);

    assert.equal(
        itinerary.mustVisitReport.included.length,
        1
    );

    assert.equal(
        itinerary.mustVisitReport.unplanned.length,
        1
    );

    assert.equal(
        itinerary.mustVisitReport.unplanned[0].reason,
        "Budget constraint"
    );
});

// ==================================================
// 16. PREFERENCE-BASED SORTING
// ==================================================

test("should consider the higher preference score POI first", async () => {
    const testPreference = {
        interests: ["history"],
        preferredActivities: [],
        mustVisitPlaces: []
    };

    const historyPOI = createPOI({
        name: "History Museum",
        category: "history"
    });

    const naturePOI = createPOI({
        name: "Nature Park",
        category: "nature"
    });

    const historyScore = calculatePreferenceScore(
        testPreference,
        historyPOI
    );

    const natureScore = calculatePreferenceScore(
        testPreference,
        naturePOI
    );

    const pois = [naturePOI, historyPOI];

    const itinerary = await generateItinerary(
        testPreference,
        pois,
        null,
        600,
        700,
        100
    );

    const expectedFirstPOI =
        historyScore > natureScore
            ? "History Museum"
            : natureScore > historyScore
                ? "Nature Park"
                : "Nature Park";

    assert.equal(itinerary[0].poi, expectedFirstPOI);

    
});


test("should handle null and undefined POIs safely", async () => {
    const pois = [
        null,
        undefined,
        createPOI()
    ];

    const itinerary = await generateItinerary(
        preference,
        pois,
        null,
        600,
        700,
        100
    );

    assert.equal(itinerary.length, 1);
    assert.equal(itinerary[0].poi, "Charminar");
});
