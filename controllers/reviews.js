const mongoose = require("mongoose");
const Listing = require("../models/listing.js");
const Review = require("../models/review.js");


// Create Review
module.exports.createReview = async (req, res) => {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
        req.flash("error", "Invalid listing ID");
        return res.redirect("/listings");
    }

    const session = await mongoose.startSession();

    try {
        let listing;

        await session.withTransaction(async () => {
            listing = await Listing.findById(id).session(session);

            if (!listing) {
                const error = new Error("Listing not found");
                error.status = 404;
                throw error;
            }

            const newReview = new Review({
                ...req.body.review,
                author: req.user._id
            });

            await newReview.save({ session });

            listing.reviews.push(newReview._id);

            await listing.save({ session });
        });

        req.flash("success", "New Review Added");
        return res.redirect(`/listings/${id}`);

    } catch (err) {
        if (err.status === 404) {
            req.flash("error", "Listing does not exist");
            return res.redirect("/listings");
        }

        throw err;

    } finally {
        await session.endSession();
    }
};


// Delete Review
module.exports.deleteReview = async (req, res) => {
    const { id, reviewId } = req.params;

    if (
        !mongoose.isValidObjectId(id) ||
        !mongoose.isValidObjectId(reviewId)
    ) {
        req.flash("error", "Invalid listing or review ID");
        return res.redirect("/listings");
    }

    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const listing = await Listing.findById(id).session(session);
            const review = await Review.findById(reviewId).session(session);

            if (!listing || !review) {
                const error = new Error("Listing or review not found");
                error.status = 404;
                throw error;
            }

            const reviewExists = listing.reviews.some(
                reviewRef => reviewRef.equals(review._id)
            );

            if (!reviewExists) {
                const error = new Error("Review does not belong to this listing");
                error.status = 404;
                throw error;
            }

            listing.reviews.pull(review._id);

            await listing.save({ session });

            await Review.deleteOne(
                { _id: review._id },
                { session }
            );
        });

        req.flash("success", "Review Deleted!");
        return res.redirect(`/listings/${id}`);

    } catch (err) {
        if (err.status === 404) {
            req.flash("error", err.message);
            return res.redirect(`/listings/${id}`);
        }

        throw err;

    } finally {
        await session.endSession();
    }
};
