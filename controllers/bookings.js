const Booking = require('../models/booking');
const Listing = require('../models/listing');
const razorpay = require('../utils/razorpay');
const crypto = require('crypto');
const mongoose = require('mongoose');
const sendBookingEmail = require('../utils/sendEmail');
const generateInvoice = require('../utils/generateInvoice');
const Trip = require("../models/trip.js");

const HOLD_DURATION = 10 * 60 * 1000;


// Convert date-only input into UTC midnight.
const parseBookingDate = (value) => {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return null;
    }

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null;
    }

    return date;
};


const hasValidSignature = (body, signature) => {
    if (
        typeof signature !== "string" ||
        !process.env.RAZORPAY_KEY_SECRET
    ) {
        return false;
    }

    const expected = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(body)
        .digest();

    let received;

    try {
        received = Buffer.from(signature, "hex");
    } catch {
        return false;
    }

    return (
        received.length === expected.length &&
        crypto.timingSafeEqual(received, expected)
    );
};


// CREATE BOOKING AND TEMPORARILY RESERVE DATES

module.exports.createBooking = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const { id } = req.params;
        const { checkIn, checkOut, guests, tripId } = req.body;

        const checkInDate = parseBookingDate(checkIn);
        const checkOutDate = parseBookingDate(checkOut);

        if (
            !checkInDate ||
            !checkOutDate ||
            checkOutDate <= checkInDate
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide valid check-in and check-out dates."
            });
        }

        const guestCount = Number(guests);

        if (
            !Number.isInteger(guestCount) ||
            guestCount < 1 ||
            guestCount > 20
        ) {
            return res.status(400).json({
                success: false,
                message: "Please provide a valid number of guests."
            });
        }

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid listing ID."
            });
        }

        let validTripId;

        if (tripId && tripId !== "null" && tripId !== "undefined") {
            if (!mongoose.Types.ObjectId.isValid(tripId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid trip ID."
                });
            }

            const trip = await Trip.findOne({
                _id: tripId,
                userId: req.user._id
            });

            if (!trip) {
                return res.status(404).json({
                    success: false,
                    message: "Trip not found."
                });
            }

            validTripId = trip._id;
        }

        const nights = (
            checkOutDate.getTime() - checkInDate.getTime()
        ) / (24 * 60 * 60 * 1000);

        const now = new Date();
        const expiresAt = new Date(now.getTime() + HOLD_DURATION);

        let createdBooking;

        await session.withTransaction(async () => {

            // Serialize competing reservations for the same listing.
            const listing = await Listing.findOneAndUpdate(
                { _id: id },
                { $inc: { reservationVersion: 1 } },
                {
                    new: true,
                    session
                }
            );

            if (!listing) {
                throw new Error("LISTING_NOT_FOUND");
            }

            // Check overlapping active bookings.
            const overlappingBooking = await Booking.findOne({
                listing: id,

                $or: [
                    { status: "confirmed" },
                    {
                        status: "pending",
                        expiresAt: { $gt: now }
                    }
                ],

                checkIn: { $lt: checkOutDate },
                checkOut: { $gt: checkInDate }

            }).session(session);

            if (overlappingBooking) {
                throw new Error("DATES_UNAVAILABLE");
            }

            const booking = await Booking.create([{
                listing: listing._id,
                user: req.user._id,
                tripId: validTripId,
                checkIn: checkInDate,
                checkOut: checkOutDate,
                guests: guestCount,
                totalPrice: nights * listing.price,
                status: "pending",
                expiresAt
            }], { session });

            createdBooking = booking[0];
        });

        return res.json({
            success: true,
            message: "Dates temporarily reserved for 10 minutes.",
            bookingId: createdBooking._id,
            expiresAt: createdBooking.expiresAt
        });

    } catch (err) {
        console.error("Booking creation error:", err);

        if (err.message === "LISTING_NOT_FOUND") {
            return res.status(404).json({
                success: false,
                message: "Listing not found."
            });
        }

        if (err.message === "DATES_UNAVAILABLE") {
            return res.status(409).json({
                success: false,
                message: "These dates are already booked or temporarily reserved. Please select different dates."
            });
        }

        return res.status(500).json({
            success: false,
            message: "Unable to create booking. Please try again."
        });

    } finally {
        await session.endSession();
    }
};


// POST-PAYMENT PROCESSING

module.exports.processBookingPostPayment = async (bookingId) => {
    const lockToken = new mongoose.Types.ObjectId().toString();

    try {
        // Acquire the post-payment processing lock.
        const lockedBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                status: "confirmed",
                bookingEmailSentAt: null,

                $or: [
                    { postPaymentProcessingLockUntil: null },
                    {
                        postPaymentProcessingLockUntil: {
                            $lte: new Date()
                        }
                    }
                ]
            },
            {
                $set: {
                    postPaymentProcessingToken: lockToken,
                    postPaymentProcessingLockUntil: new Date(
                        Date.now() + 5 * 60 * 1000
                    )
                }
            },
            { new: true }
        );

        // Another request may already own the lock.
        if (!lockedBooking) {
            const latestBooking = await Booking.findById(bookingId);

            if (!latestBooking) {
                throw new Error("Booking not found.");
            }

            return {
                completed: Boolean(latestBooking.bookingEmailSentAt),
                processing: !latestBooking.bookingEmailSentAt
            };
        }

        const booking = await Booking.findOne({
            _id: bookingId,
            status: "confirmed",
            postPaymentProcessingToken: lockToken
        })
            .populate("user")
            .populate("listing");

        if (!booking) {
            throw new Error("Unable to load confirmed booking.");
        }

        // Activate associated trip.
        if (booking.tripId) {
            await Trip.findByIdAndUpdate(
                booking.tripId,
                { status: "active" }
            );
        }

        // Generate invoice only if not already recorded.
        let invoicePath = booking.invoicePath;

        if (!invoicePath) {
            invoicePath = await generateInvoice(
                booking,
                booking.listing,
                booking.user
            );

            const invoiceUpdate = await Booking.updateOne(
                {
                    _id: bookingId,
                    status: "confirmed",
                    postPaymentProcessingToken: lockToken
                },
                {
                    $set: {
                        invoicePath,
                        invoiceGeneratedAt: new Date()
                    }
                }
            );

            if (invoiceUpdate.modifiedCount !== 1) {
                throw new Error("Unable to save generated invoice.");
            }
        }

        // Send email only if not already recorded as sent.
        if (!booking.bookingEmailSentAt) {
            await sendBookingEmail({
                to: booking.user.email,
                listingTitle: booking.listing.title,
                checkIn: booking.checkIn.toDateString(),
                checkOut: booking.checkOut.toDateString(),
                guests: booking.guests,
                totalPrice: booking.totalPrice,
                paymentId: booking.paymentId,
                invoicePath
            });

            const emailUpdate = await Booking.updateOne(
                {
                    _id: bookingId,
                    status: "confirmed",
                    postPaymentProcessingToken: lockToken,
                    bookingEmailSentAt: null
                },
                {
                    $set: {
                        bookingEmailSentAt: new Date()
                    }
                }
            );

            if (emailUpdate.modifiedCount !== 1) {
                throw new Error("Unable to record email delivery.");
            }
        }

        return {
            completed: true,
            processing: false
        };

    } finally {
        // Release only the lock owned by this request.
        // Cleanup errors must not hide the original processing error.
        try {
            await Booking.updateOne(
                { postPaymentProcessingToken: lockToken },
                {
                    $unset: {
                        postPaymentProcessingToken: 1,
                        postPaymentProcessingLockUntil: 1
                    }
                }
            );

        } catch (lockError) {
            console.error(
                "Post-payment lock release error:",
                lockError
            );
        }
    }
};


// CREATE RAZORPAY ORDER

module.exports.createOrder = async (req, res) => {
    let lockToken = null;

    try {
        const { bookingId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(bookingId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking ID."
            });
        }

        const booking = await Booking.findOne({
            _id: bookingId,
            user: req.user._id,
            status: "pending",
            expiresAt: { $gt: new Date() }
        });

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found or reservation has expired."
            });
        }

        // Reuse existing Razorpay order.
        if (booking.orderId) {
            const existingOrder = await razorpay.orders.fetch(
                booking.orderId
            );

            return res.json(existingOrder);
        }

        lockToken = new mongoose.Types.ObjectId().toString();

        // Atomically acquire order creation lock.
        const lockedBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                user: req.user._id,
                status: "pending",
                expiresAt: { $gt: new Date() },

                $or: [
                    { orderId: { $exists: false } },
                    { orderId: null }
                ],

                $and: [
                    {
                        $or: [
                            { orderCreationLockUntil: null },
                            {
                                orderCreationLockUntil: {
                                    $lte: new Date()
                                }
                            }
                        ]
                    }
                ]
            },
            {
                $set: {
                    orderCreationToken: lockToken,
                    orderCreationLockUntil: new Date(
                        Date.now() + 2 * 60 * 1000
                    )
                }
            },
            { new: true }
        );

        if (!lockedBooking) {
            const latestBooking = await Booking.findOne({
                _id: bookingId,
                user: req.user._id,
                status: "pending",
                expiresAt: { $gt: new Date() }
            });

            if (!latestBooking) {
                return res.status(404).json({
                    success: false,
                    message: "Reservation has expired."
                });
            }

            if (latestBooking.orderId) {
                const existingOrder = await razorpay.orders.fetch(
                    latestBooking.orderId
                );

                return res.json(existingOrder);
            }

            return res.status(409).json({
                success: false,
                message: "Payment order is currently being created. Please try again shortly."
            });
        }

        // Create Razorpay order.
        const order = await razorpay.orders.create({
            amount: Math.round(lockedBooking.totalPrice * 100),
            currency: "INR",
            receipt: `booking_${bookingId}`
        });

        // Attach order only if this request still owns the lock.
        const updatedBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                user: req.user._id,
                status: "pending",
                expiresAt: { $gt: new Date() },
                orderCreationToken: lockToken,

                $or: [
                    { orderId: { $exists: false } },
                    { orderId: null }
                ]
            },
            {
                $set: {
                    orderId: order.id
                },
                $unset: {
                    orderCreationToken: 1,
                    orderCreationLockUntil: 1
                }
            },
            { new: true }
        );

        if (!updatedBooking) {
            return res.status(409).json({
                success: false,
                message: "Unable to attach the payment order. Please refresh and try again."
            });
        }

        return res.json(order);

    } catch (err) {
        console.error("Razorpay order creation error:", err);

        return res.status(500).json({
            success: false,
            message: "Unable to create payment order."
        });

    } finally {
        if (lockToken) {
            try {
                await Booking.updateOne(
                    { orderCreationToken: lockToken },
                    {
                        $unset: {
                            orderCreationToken: 1,
                            orderCreationLockUntil: 1
                        }
                    }
                );

            } catch (lockError) {
                console.error(
                    "Order creation lock release error:",
                    lockError
                );
            }
        }
    }
};


// VERIFY PAYMENT


module.exports.verifyPayment = async (req, res) => {

    // Handle post-payment processing independently.
    // Email/invoice failures must not affect payment verification.
    const safelyProcessPostPayment = async (bookingId) => {
        try {
            return await module.exports.processBookingPostPayment(bookingId);
        } catch (postPaymentError) {
            console.error(
                "Post-payment processing error:",
                postPaymentError
            );

            return {
                completed: false,
                processing: true
            };
        }
    };

    try {
        const {
            razorpay_order_id,
            razorpay_payment_id,
            razorpay_signature,
            bookingId
        } = req.body;

        if (!mongoose.Types.ObjectId.isValid(bookingId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking ID."
            });
        }

        const booking = await Booking.findOne({
            _id: bookingId,
            user: req.user._id
        });

        if (!booking) {
            return res.status(404).json({
                success: false,
                message: "Booking not found."
            });
        }

        // Handle retries for an already-confirmed payment.
        if (booking.status === "confirmed") {

            if (
                booking.paymentId !== razorpay_payment_id ||
                booking.orderId !== razorpay_order_id
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid booking or payment order."
                });
            }

            const processingResult =
                await safelyProcessPostPayment(bookingId);

            req.flash("success", "Payment Verified Successfully!");

            return res.json({
                success: true,
                message: processingResult.completed
                    ? "Payment already verified. Booking confirmation is complete."
                    : "Payment verified successfully. Booking confirmation is pending."
            });
        }

        if (
            booking.status !== "pending" ||
            booking.orderId !== razorpay_order_id
        ) {
            return res.status(400).json({
                success: false,
                message: "Invalid booking or payment order."
            });
        }

        const body = `${razorpay_order_id}|${razorpay_payment_id}`;

        if (!hasValidSignature(body, razorpay_signature)) {
            return res.status(400).json({
                success: false,
                message: "Invalid payment signature."
            });
        }

        // Verify payment directly with Razorpay.
        const razorpayPayment = await razorpay.payments.fetch(
            razorpay_payment_id
        );

        const expectedAmount = Math.round(
            Number(booking.totalPrice) * 100
        );

        if (
            razorpayPayment.order_id !== razorpay_order_id ||
            razorpayPayment.amount !== expectedAmount ||
            razorpayPayment.currency !== "INR"
        ) {
            return res.status(400).json({
                success: false,
                message: "Payment details do not match the booking."
            });
        }

        if (razorpayPayment.status !== "captured") {
            return res.status(409).json({
                success: false,
                message: "Payment has not been captured yet. Please try again."
            });
        }

        // Confirm only if the reservation has not expired.
        const confirmedBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                user: req.user._id,
                status: "pending",
                orderId: razorpay_order_id,
                expiresAt: { $gt: new Date() }
            },
            {
                $set: {
                    status: "confirmed",
                    paymentId: razorpay_payment_id
                }
            },
            { new: true }
        );

        if (!confirmedBooking) {

            // Check whether another request confirmed this payment.
            const latestBooking = await Booking.findById(bookingId);

            if (
                latestBooking &&
                latestBooking.status === "confirmed" &&
                latestBooking.paymentId === razorpay_payment_id &&
                latestBooking.orderId === razorpay_order_id
            ) {
                const processingResult =
                    await safelyProcessPostPayment(bookingId);

                req.flash("success", "Payment Verified Successfully!");

                return res.json({
                    success: true,
                    message: processingResult.completed
                        ? "Payment already verified. Booking confirmation is complete."
                        : "Payment verified successfully. Booking confirmation is pending."
                });
            }

            // Booking expired, was cancelled, or another payment was used.
            // Refund this captured payment.
            try {
                await razorpay.payments.refund(razorpay_payment_id, {
                    amount: expectedAmount
                });

                await Booking.updateOne(
                    {
                        _id: bookingId,
                        status: "pending"
                    },
                    {
                        $set: {
                            status: "cancelled",
                            paymentId: razorpay_payment_id
                        }
                    }
                );

                return res.status(409).json({
                    success: false,
                    message: "Your reservation could not be confirmed. A refund has been initiated."
                });

            } catch (refundError) {
                console.error("Automatic refund error:", refundError);

                return res.status(409).json({
                    success: false,
                    message: "Your reservation could not be confirmed after payment. Please contact support for a refund."
                });
            }
        }

        // Payment is confirmed.
        // Post-payment failures must not change payment success.
        const processingResult =
            await safelyProcessPostPayment(bookingId);

        req.flash("success", "Payment Verified Successfully!");

        return res.json({
            success: true,
            message: processingResult.completed
                ? "Payment verified and booking confirmation completed."
                : "Payment verified successfully. Booking confirmation is pending."
        });

    } catch (err) {
        // Only actual payment verification / critical verification errors
        // should reach this catch block.
        console.error("Payment verification error:", err);

        return res.status(500).json({
            success: false,
            message: "Payment verification failed. Please contact support if your payment was deducted."
        });
    }
};



// RENDER PAYMENT PAGE


module.exports.renderPaymentPage = async (req, res) => {
    try {
        const { bookingId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(bookingId)) {
            req.flash("error", "Invalid booking.");
            return res.redirect("/profile");
        }

        const booking = await Booking.findOne({
            _id: bookingId,
            user: req.user._id,
            status: "pending"
        }).populate("listing");

        if (!booking || !booking.listing) {
            req.flash("error", "Booking not found or no longer available.");
            return res.redirect("/profile");
        }

        if (
            !booking.expiresAt ||
            booking.expiresAt <= new Date()
        ) {
            await Booking.updateOne(
                {
                    _id: bookingId,
                    user: req.user._id,
                    status: "pending"
                },
                {
                    $set: { status: "cancelled" },
                    $unset: {
                        orderCreationToken: 1,
                        orderCreationLockUntil: 1
                    }
                }
            );

            req.flash("error", "Your reservation has expired.");
            return res.redirect(`/listings/${booking.listing._id}`);
        }

        return res.render("bookings/payment", { booking });

    } catch (err) {
        console.error("Payment page error:", err);

        req.flash("error", "Unable to open payment page.");
        return res.redirect("/profile");
    }
};




// ABANDON PENDING BOOKING (PAYMENT PAGE BACK BUTTON)
module.exports.abandonPendingBooking = async (req, res) => {

    try {

        const { bookingId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(bookingId)) {

            return res.status(400).json({
                success: false,
                message: "Invalid booking ID."
            });
        }

        // Cancel only a pending booking belonging to this user.
        // Do not cancel confirmed or paid bookings.
        const cancelledBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                user: req.user._id,
                status: "pending"
            },
            {
                $set: {
                    status: "cancelled"
                },
                $unset: {
                    orderCreationToken: 1,
                    orderCreationLockUntil: 1
                }
            },
            {
                new: true
            }
        );

        if (cancelledBooking) {

            return res.json({
                success: true,
                message: "Reservation released successfully."
            });
        }

        // Check whether it was already cancelled.
        const existingBooking = await Booking.findOne({
            _id: bookingId,
            user: req.user._id
        });

        if (!existingBooking) {

            return res.status(404).json({
                success: false,
                message: "Booking not found."
            });
        }

        if (existingBooking.status === "cancelled") {

            return res.json({
                success: true,
                message: "Reservation was already released."
            });
        }

        if (existingBooking.status === "confirmed") {

            return res.status(409).json({
                success: false,
                message: "This booking is already confirmed and cannot be abandoned."
            });
        }

        return res.status(409).json({
            success: false,
            message: "Reservation could not be released."
        });

    } catch (err) {

        console.error("Pending booking abandonment error:", err);

        return res.status(500).json({
            success: false,
            message: "Unable to release reservation."
        });
    }
};




// CANCEL BOOKING

module.exports.deleteBooking = async (req, res) => {
    try {
        const { bookingId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(bookingId)) {
            req.flash("error", "Invalid booking ID.");
            return res.redirect("/profile");
        }

        // Atomically cancel only an active booking.
        const cancelledBooking = await Booking.findOneAndUpdate(
            {
                _id: bookingId,
                user: req.user._id,
                status: { $in: ["pending", "confirmed"] }
            },
            {
                $set: {
                    status: "cancelled"
                },
                $unset: {
                    orderCreationToken: 1,
                    orderCreationLockUntil: 1
                }
            },
            { new: true }
        );

        if (!cancelledBooking) {
            req.flash(
                "error",
                "Booking not found or has already been processed."
            );
            return res.redirect("/profile");
        }

        req.flash("success", "Booking cancelled successfully!");

        return res.redirect("/profile");

    } catch (err) {
        console.error("Booking cancellation error:", err);

        req.flash("error", "Unable to cancel booking");

        return res.redirect("/profile");
    }
};
