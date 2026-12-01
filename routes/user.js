
const express = require("express");
const router = express.Router();

const wrapAsync = require("../utils/wrapAsync.js");
const passport = require("passport");

const {
    savedRedirectUrl,
    isLoggedIn,
    isLoggedOut
} = require("../middleware.js");

const userController = require("../controllers/users.js");
const Booking = require("../models/booking.js");


// Signup
router.route("/signup")
    .get(isLoggedOut, userController.renderSignupForm)
    .post(isLoggedOut, wrapAsync(userController.signup));


// Login
router.route("/login")
    .get(isLoggedOut, userController.renderLoginForm)
    .post(
        isLoggedOut,
        savedRedirectUrl,
        passport.authenticate("local", {
            failureRedirect: "/login",
            failureFlash: true
        }),
        userController.login
    );


// Logout
router.get("/logout", isLoggedIn, userController.logout);


// Google OAuth
router.get("/auth/google",
    passport.authenticate("google", {
        scope: ["profile", "email"]
    })
);

router.get("/auth/google/callback",
    passport.authenticate("google", {
        failureRedirect: "/login",
        failureFlash: true
    }),
    (req, res) => {
        req.flash("success", "Welcome to WanderSphere!");
        return res.redirect("/listings");
    }
);


// User Profile
router.get("/profile", isLoggedIn,
    wrapAsync(async (req, res) => {
        const bookings = await Booking.find({
            user: req.user._id
        })
            .populate("listing")
            .sort({ createdAt: -1 });

        return res.render("users/profile", {
            bookings
        });
    })
);


module.exports = router;
