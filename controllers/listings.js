const mongoose = require("mongoose");
const Listing = require("../models/listing.js");
const mbxGeocoding = require("@mapbox/mapbox-sdk/services/geocoding");

// Mapbox Geocoding Client
const getGeocodingClient = () => {
    if (!process.env.MAP_TOKEN) {
        throw new Error("Mapbox API token is missing");
    }

    return mbxGeocoding({
        accessToken: process.env.MAP_TOKEN
    });
};


// Validate Listing Input
const validateListingData = (data) => {
    if (!data || typeof data !== "object") {
        return "Please provide listing details";
    }

    const {
        title,
        description,
        price,
        location,
        country
    } = data;

    // Title validation
    if (
        typeof title !== "string" ||
        title.trim().length < 3 ||
        title.trim().length > 100 ||
        !/^[\p{L}\p{N}\s&'().,!-]+$/u.test(title.trim())
    ) {
        return "Title must contain 3-100 characters and valid text";
    }

    // Description validation
    if (
        typeof description !== "string" ||
        description.trim().length < 10 ||
        description.trim().length > 1000 ||
        !/^[\p{L}\p{N}\s.,!?'"():;&/+\-]+$/u.test(description.trim())
    ) {
        return "Description must contain 10-1000 characters and valid text";
    }

    // Price validation
    if (
        typeof price !== "string" &&
        typeof price !== "number"
    ) {
        return "Price must be a valid number";
    }

    const priceString = String(price).trim();

    if (
        !/^\d+(\.\d{1,2})?$/.test(priceString) ||
        !Number.isFinite(Number(priceString)) ||
        Number(priceString) < 0
    ) {
        return "Price must contain only numbers and an optional decimal value";
    }

    // Location validation
    if (
        typeof location !== "string" ||
        location.trim().length < 2 ||
        location.trim().length > 120 ||
        !/^[\p{L}\p{N}\s,.'/-]+$/u.test(location.trim())
    ) {
        return "Please enter a valid location";
    }

    // Country validation
    if (
        typeof country !== "string" ||
        country.trim().length < 2 ||
        country.trim().length > 60 ||
        !/^[\p{L}\s-]+$/u.test(country.trim())
    ) {
        return "Please enter a valid country name";
    }

    // Current application supports India only
    if (country.trim().toLowerCase() !== "india") {
        return "Currently, listings are supported only in India";
    }

    return null;
};


// Get Coordinates using Mapbox
const getCoordinates = async (location, country) => {
    if (
        typeof location !== "string" ||
        !location.trim() ||
        typeof country !== "string" ||
        !country.trim()
    ) {
        return null;
    }

    const geocodingClient = getGeocodingClient();

    const response = await geocodingClient
        .forwardGeocode({
            query: location.trim(),
            countries: ["in"],
            types: ["place", "locality", "neighborhood", "address"],
            limit: 1
        })
        .send();

    const feature = response.body?.features?.[0];

    if (!feature) {
        return null;
    }

    const coordinates = feature.geometry?.coordinates;

    if (
        !Array.isArray(coordinates) ||
        coordinates.length !== 2 ||
        !Number.isFinite(coordinates[0]) ||
        !Number.isFinite(coordinates[1]) ||
        coordinates[0] < -180 ||
        coordinates[0] > 180 ||
        coordinates[1] < -90 ||
        coordinates[1] > 90
    ) {
        return null;
    }

    const countryContext = feature.context?.find(
        item => item.id.startsWith("country.")
    );

    const returnedCountry = countryContext?.text;

    if (
        !returnedCountry ||
        returnedCountry.toLowerCase() !== country.trim().toLowerCase()
    ) {
        return null;
    }

    return {
        type: "Point",
        coordinates
    };
};


// Index Route
module.exports.index = async (req, res) => {
    const allListings = await Listing.find({});

    return res.render("listings/index", {
        allListings
    });
};


// Render New Form
module.exports.renderNewForm = (req, res) => {
    return res.render("listings/new.ejs");
};


// Show Listing
module.exports.showListings = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
        req.flash("error", "Invalid listing ID");
        return res.redirect("/listings");
    }

    const listing = await Listing.findById(id)
        .populate({
            path: "reviews",
            populate: {
                path: "author"
            }
        })
        .populate("owner");

    if (!listing) {
        req.flash("error", "Listing you requested does not exist");
        return res.redirect("/listings");
    }

    return res.render("listings/show.ejs", {
        listing
    });
};


// Create Listing
module.exports.createListing = async (req, res) => {
    const listingData = req.body.listing;

    // Validate all input fields
    const validationError = validateListingData(listingData);

    if (validationError) {
        req.flash("error", validationError);
        return res.redirect("/listings/new");
    }

    let geometry;

    try {
        geometry = await getCoordinates(
            listingData.location,
            listingData.country
        );
    } catch (err) {
        console.error("Listing Geocoding Error:", err.message);

        req.flash("error", "Unable to verify the location. Please try again.");
        return res.redirect("/listings/new");
    }

    if (!geometry) {
        req.flash(
            "error",
            "Location could not be found. Please enter a valid location."
        );

        return res.redirect("/listings/new");
    }

    const newListing = new Listing({
        title: listingData.title.trim(),
        description: listingData.description.trim(),
        price: Number(listingData.price),
        location: listingData.location.trim(),
        country: listingData.country.trim(),
        geometry,
        image: {
            url: req.file
                ? req.file.path
                : "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=60",
            filename: req.file
                ? req.file.filename
                : "default"
        },
        owner: req.user._id
    });

    await newListing.save();

    req.flash("success", "New Listing created!");
    return res.redirect("/listings");
};


// Render Edit Form
module.exports.renderEditForm = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
        req.flash("error", "Invalid listing ID");
        return res.redirect("/listings");
    }

    const listing = await Listing.findById(id);

    if (!listing) {
        req.flash("error", "Listing you requested does not exist");
        return res.redirect("/listings");
    }

    let originalImageUrl = listing.image?.url || "";

    if (originalImageUrl) {
        originalImageUrl = originalImageUrl.replace(
            "/upload",
            "/upload/w_250"
        );
    }

    return res.render("listings/edit.ejs", {
        listing,
        originalImageUrl
    });
};


// Update Listing
module.exports.updateListing = async (req, res) => {
    const { id } = req.params;
    const listingData = req.body.listing;

    if (!mongoose.isValidObjectId(id)) {
        req.flash("error", "Invalid listing ID");
        return res.redirect("/listings");
    }

    if (!listingData) {
        req.flash("error", "Please provide listing details");
        return res.redirect(`/listings/${id}/edit`);
    }

    const listing = await Listing.findById(id);

    if (!listing) {
        req.flash("error", "Listing you requested does not exist");
        return res.redirect("/listings");
    }

    // Validate updated fields
    const validationError = validateListingData({
        title: listingData.title !== undefined
            ? listingData.title
            : listing.title,

        description: listingData.description !== undefined
            ? listingData.description
            : listing.description,

        price: listingData.price !== undefined
            ? listingData.price
            : listing.price,

        location: listingData.location !== undefined
            ? listingData.location
            : listing.location,

        country: listingData.country !== undefined
            ? listingData.country
            : listing.country
    });

    if (validationError) {
        req.flash("error", validationError);
        return res.redirect(`/listings/${id}/edit`);
    }

    const newLocation = listingData.location !== undefined
        ? listingData.location.trim()
        : listing.location;

    const newCountry = listingData.country !== undefined
        ? listingData.country.trim()
        : listing.country;

    // Update coordinates if location or country changes
    if (
        newLocation !== listing.location ||
        newCountry !== listing.country
    ) {
        let geometry;

        try {
            geometry = await getCoordinates(newLocation, newCountry);
        } catch (err) {
            console.error("Listing Geocoding Error:", err.message);

            req.flash("error", "Unable to update location. Please try again.");
            return res.redirect(`/listings/${id}/edit`);
        }

        if (!geometry) {
            req.flash(
                "error",
                "Location could not be found. Please enter a valid location."
            );

            return res.redirect(`/listings/${id}/edit`);
        }

        listing.geometry = geometry;
    }

    // Update permitted fields
    if (listingData.title !== undefined) {
        listing.title = listingData.title.trim();
    }

    if (listingData.description !== undefined) {
        listing.description = listingData.description.trim();
    }

    if (listingData.price !== undefined) {
        listing.price = Number(listingData.price);
    }

    if (listingData.location !== undefined) {
        listing.location = newLocation;
    }

    if (listingData.country !== undefined) {
        listing.country = newCountry;
    }

    // Update image if a new one was uploaded
    if (req.file) {
        listing.image = {
            url: req.file.path,
            filename: req.file.filename
        };
    }

    await listing.save();

    req.flash("success", "Listing Updated");
    return res.redirect(`/listings/${id}`);
};


// Delete Listing
module.exports.deleteListing = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
        req.flash("error", "Invalid listing ID");
        return res.redirect("/listings");
    }

    const deletedListing = await Listing.findByIdAndDelete(id);

    if (!deletedListing) {
        req.flash("error", "Listing you requested does not exist");
        return res.redirect("/listings");
    }

    req.flash("success", "Listing Deleted");
    return res.redirect("/listings");
};
