
const express = require('express');
const router = express.Router({ mergeParams: true });

const {
    createBooking,
    createOrder,
    verifyPayment,
    deleteBooking,
    renderPaymentPage,
    abandonPendingBooking
} = require('../controllers/bookings');

const { isLoggedIn } = require('../middleware');

// Create reservation
router.post('/', isLoggedIn, createBooking);

// Render dedicated payment page
router.get('/:bookingId/payment', isLoggedIn, renderPaymentPage);

// Create Razorpay order
router.post('/:bookingId/create-order', isLoggedIn, createOrder);

// Verify payment
router.post('/verify-payment', isLoggedIn, verifyPayment);

// Cancel booking
router.delete('/:bookingId', isLoggedIn, deleteBooking);

// Abandon unpaid reservation from payment page
router.post('/:bookingId/abandon', isLoggedIn, abandonPendingBooking);

module.exports = router;
