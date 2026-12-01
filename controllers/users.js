const User = require("../models/user.js");

module.exports.renderSignupForm = (req, res) => {
    return res.render("users/signup", {
        hideSearchBar: true
    });
};

module.exports.signup = async (req, res, next) => {
    try {
        const { username, email, password } = req.body;

        if (
            typeof username !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            !username.trim() ||
            !email.trim() ||
            !password
        ) {
            req.flash("error", "Please provide username, email and password");
            return res.redirect("/signup");
        }

        const newUser = new User({
            email: email.trim(),
            username: username.trim()
        });

        const registeredUser = await User.register(newUser, password);

        req.login(registeredUser, (err) => {
            if (err) return next(err);

            req.flash("success", "Welcome to WanderSphere!");
            return res.redirect("/listings");
        });

    } catch (err) {
        console.error("Signup Error:", err);
        req.flash("error", err.message || "Unable to create account");
        return res.redirect("/signup");
    }
};

module.exports.renderLoginForm = (req, res) => {
    return res.render("users/login.ejs", {
        hideSearchBar: true
    });
};

module.exports.login = (req, res) => {
    req.flash("success", "Welcome back to WanderSphere!");

    const redirectUrl = res.locals.redirectUrl || "/listings";
    delete req.session.redirectUrl;

    return res.redirect(redirectUrl);
};

module.exports.logout = (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);

        req.flash("success", "You are logged out!");
        return res.redirect("/listings");
    });
};
