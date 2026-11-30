
const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const bookingSchema = new Schema({
    listing: {
        type: Schema.Types.ObjectId,
        ref: "Listing",
        required: true
    },

    user: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },

    tripId: {
        type: Schema.Types.ObjectId,
        ref: "Trip",
    },

    checkIn: {
        type: Date,
        required: true,
    },

    checkOut: {
        type: Date,
        required: true,
    },

    guests: {
        type: Number,
        default: 1,
        min: 1,
        max: 20
    },

    totalPrice: {
        type: Number,
        required: true,
        min: 0
    },

    status: {
        type: String,
        enum: ["pending", "confirmed", "cancelled"],
        default: "pending",
        index: true
    },

    expiresAt: {
        type: Date,
        default: null,
        index: true
    },

    paymentId: String,

    orderId: String,

    // Prevent multiple requests from creating Razorpay orders simultaneously.
    orderCreationToken: {
        type: String,
        default: null
    },

    orderCreationLockUntil: {
        type: Date,
        default: null
    },

    // Post-payment processing status.
    invoicePath: {
        type: String,
        default: null
    },

    invoiceGeneratedAt: {
        type: Date,
        default: null
    },

    bookingEmailSentAt: {
        type: Date,
        default: null
    },

    // Prevent simultaneous invoice/email processing.
    postPaymentProcessingToken: {
        type: String,
        default: null
    },

    postPaymentProcessingLockUntil: {
        type: Date,
        default: null
    }

}, { timestamps: true });


// Validate booking dates.
bookingSchema.pre('validate', function () {
    if (
        this.checkIn &&
        this.checkOut &&
        this.checkOut <= this.checkIn
    ) {
        this.invalidate(
            'checkOut',
            'Check-out must be after check-in'
        );
    }
});


// Optimize hotel availability queries.
bookingSchema.index({
    listing: 1,
    status: 1,
    checkIn: 1,
    checkOut: 1
});


// Optimize user profile booking queries.
bookingSchema.index({
    user: 1,
    createdAt: -1
});


const bookingModel = mongoose.model('Booking', bookingSchema);

module.exports = bookingModel;
