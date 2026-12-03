if(process.env.NODE_ENV != "production"){
    require('dotenv').config();
}

const express = require("express");
const app = express();
const mongoose = require("mongoose");
const path = require("path");
const methodOverride = require("method-override");
const ejsMate = require("ejs-mate");
const ExpressError = require("./utils/ExpressError.js");
const session = require("express-session");
const MongoStore = require('connect-mongo');
const flash = require("connect-flash");

const passport = require("passport");
const LocalStrategy = require("passport-local");
const GoogleStrategy = require("passport-google-oauth20").Strategy;

const User = require("./models/user.js");
// const MONGO_URL = "mongodb://127.0.0.1:27017/wanderlust";
const dbUrl = process.env.ATLASDB_URL;

//we need to use flash above this routes only bcoz with help this routes we'll use flash
//These are from route -- express router
const listingRouter = require("./routes/listing.js");
const reviewRouter = require("./routes/review.js");
const userRouter = require("./routes/user.js");
const bookingRouter = require('./routes/booking.js');
const preferenceRouter = require("./routes/preferences.js");
const poiRouter = require("./routes/poi.js");
const tripRouter = require("./routes/trips.js");
const itineraryRouter = require("./routes/itinerary.js");
const disruptionRouter = require("./routes/disruption.js");
const { isLoggedIn } = require("./middleware.js");


const { access } = require('fs');


const store = MongoStore.create({
    mongoUrl: dbUrl,
    crypto:{
        secret: process.env.SECRET,
    },
    touchAfter: 24 * 3600,
});
store.on("error",(err)=>{
    console.log("ERROR OCCURED IN MONGO STORE",err);
});
const sessionOptions = {
    store: store,
    secret: process.env.SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: {
        expires: Date.now() + 7 * 24 * 60 * 60 * 1000,
        maxAge: 7 * 24 * 60 * 60 * 1000,
        httpOnly: true,
    },
};



main()
.then(()=>{
    console.log("connected to DB");
}).catch((err)=>{
    console.log(err);
});

// console.log("Connecting to : ",process.env.ATLASDB_URL);

async function main(){
    await mongoose.connect(dbUrl);
}


app.engine("ejs",ejsMate);
app.set("view engine","ejs");
app.set("views",path.join(__dirname,"views"));
app.use(express.urlencoded({extended: true}));
app.use(express.json());
app.use(methodOverride("_method"));
app.use(express.static(path.join(__dirname,"/public")));

app.use((req, res, next) => {
    if (req.path.includes("/disruption")) {
        console.log("CONTENT TYPE:", req.headers["content-type"]);
        console.log("REQUEST BODY:", req.body);
    }
    next();
});


// app.get("/",(req,res)=>{
//     res.send("Hi! I'm root");
// });
app.use(session(sessionOptions));
app.use(flash());

//we need to use passport below it becuase ...to implement localStrategy we need session
//so repeatedly it is not required to login every time so... we need to use it here
app.use(passport.initialize());
app.use(passport.session());
passport.use(new LocalStrategy(User.authenticate()));

// OAuth Flow
passport.use(
    new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL
    },
    async(accessToken, refreshToken, profile, cb) =>{
        try{
            let existingUser = await User.findOne({
                googleId: profile.id,
            });
    
            if(existingUser) return cb(null, existingUser);
    
            let newUser = new User({
                googleId: profile.id,
                username: profile.emails[0].value,
                email: profile.emails[0].value,
            });
    
            await newUser.save();
    
            cb(null, newUser);
        } catch(err){
            cb(err, null);
        }

    }
));

passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());



//Middle Ware
app.use((req,res,next)=>{
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    res.locals.currUser = req.user;
    next();
});

//Creating Demo User
// app.get("/demouser",async(req,res)=>{
//     let fakeUser = new User({
//         email: "student@gmail.com",
//         username: "delta-student"
//     });
//     //register is a static method 
//     //it a gives convenience method to register a new user instance with given password
//     //And also checks if username is unique or not
//     let registeredUser = await User.register(fakeUser,"helloworld");
//     res.send(registeredUser);
// });


app.use("/listings",listingRouter);
app.use("/listings/:id/reviews",reviewRouter);
app.use("/",userRouter);
app.use('/listings/:id/bookings', bookingRouter);
app.use('/bookings', bookingRouter);
app.use("/api/preferences", preferenceRouter);
app.use("/api/pois", poiRouter);
app.use("/api/trips", tripRouter);
app.use("/api/trips", itineraryRouter);
app.use("/api/trips", disruptionRouter);


//==== ROUTES ==== //

// Your Trips page
app.get("/your-trips", isLoggedIn, (req, res) => {
    res.render("trips/index");
});

// New Trip page
app.get("/trips/new", isLoggedIn, (req, res) => {
    res.render("trips/new");
});

// Individual Trip page
app.get("/trips/:tripId", isLoggedIn, (req, res) => {
    res.render("trips/show", {
        tripId: req.params.tripId
    });
});

app.use((req,res,next)=>{
    next(new ExpressError(404,"Page Not Found"));
});


app.use((err,req,res,next)=>{
    let {statusCode=500,message="Something went Wrong!"} = err;
    res.status(statusCode).render("error.ejs",{err});
    // res.status(statusCode).send(message);
});

app.listen(8080,()=>{
    console.log("Server is listening to port 8080");
});