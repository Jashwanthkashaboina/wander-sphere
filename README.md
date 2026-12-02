 <div align="center">

# 🌍 WanderSphere

### Discover. Plan. Book. Explore.

*A full-stack travel planning and accommodation booking platform built using Node.js, Express.js, EJS, and MongoDB.*

</div>

---

## ✨ Features

### 🏨 Accommodation Booking
- Create, edit, delete, and manage property listings.
- Browse accommodation listings and view property details.
- Date-based booking system with automatic price calculation.
- Secure online payments using Razorpay.
- Automatic PDF invoice generation.
- Email booking confirmations with reference IDs.
- Personalized user profile with booking history.

### 🗺️ Smart Trip Planning
- Create personalized trips by specifying destination, dates, travellers, and budget.
- Destination geocoding and coordinate resolution using Mapbox.
- Discover destination-specific points of interest using OpenTripMap.
- Geographic validation of discovered attractions to prevent incorrect destination mapping.
- Generate personalized day-wise itineraries based on travel preferences.
- Add and track must-visit places.
- Regenerate daily itineraries and replan activities.
- Track estimated activity costs and remaining trip budget.

### 🏨 Intelligent Hotel Recommendations
- Destination-specific hotel recommendations.
- Rank hotels based on budget and itinerary.
- Consider estimated travel time between hotels and planned activities.
- Support hotel selection and trip budget updates.

### 🔐 Authentication & Security
- Secure authentication using Passport.js.
- Google OAuth 2.0 integration.
- Role-based authorization and protected routes.
- Session management and input validation.

---

## 🛠️ Tech Stack

### Frontend
- HTML5
- CSS3
- Bootstrap 5
- JavaScript
- EJS

### Backend
- Node.js
- Express.js

### Database
- MongoDB Atlas
- Mongoose

### Authentication
- Passport.js
- Passport Local
- Google OAuth 2.0

### Maps & Location Services
- Mapbox Geocoding API
- OpenTripMap API

### Payment Gateway
- Razorpay

### Additional Tools & Libraries
- Cloudinary
- Multer
- Nodemailer
- PDFKit
- Joi
- Connect-Flash
- Express Session
- MongoDB Session Store

---

## 📈 Application Workflow

### 1. Accommodation Booking

```mermaid
flowchart TD
A[User Visits WanderSphere] --> B{Authenticate}
B -->|Sign Up / Login| C[Passport.js Authentication]
B -->|Google OAuth| D[Google OAuth 2.0]
C --> E[Browse Listings]
D --> E
E --> F[View Property Details]
F --> G[Select Booking Dates]
G --> H[Calculate Total Price]
H --> I[Razorpay Payment]
I --> J{Payment Successful?}
J -->|Yes| K[Create Booking]
K --> L[Generate PDF Invoice]
L --> M[Send Confirmation Email]
M --> N[Update User Booking History]
```

### 2. Smart Trip Planning

```mermaid
flowchart TD
A[Enter Trip Details] --> B[Resolve Destination Using Mapbox]
B --> C[Obtain Verified Coordinates]
C --> D[Discover Nearby POIs Using OpenTripMap]
D --> E[Validate POI Coordinates]
E --> F[Store Validated Attractions in MongoDB]
F --> G[Generate Personalized Itinerary]
G --> H[Track Must-Visit Places]
H --> I[Calculate Estimated Expenses]
I --> J[Recommend Hotels]
J --> K[Rank Hotels by Budget and Travel Time]
K --> L[Select Hotel and Update Trip]
L --> M[Save Final Itinerary]
```

---

## 🏗️ System Architecture

```mermaid
flowchart LR

subgraph Client
User[User]
Browser[EJS Frontend]
end

subgraph Backend
Express[Express.js Server]
Passport[Passport.js]
Controllers[Controllers]
Services[Utility Services]
end

subgraph Database
Mongo[(MongoDB Atlas)]
end

subgraph ExternalServices
Mapbox[Mapbox Geocoding]
OpenTripMap[OpenTripMap POI API]
Cloudinary[Cloudinary]
Razorpay[Razorpay]
Mail[Nodemailer]
PDF[PDFKit]
end

User --> Browser
Browser --> Express
Express --> Passport
Express --> Controllers
Controllers --> Services
Controllers --> Mongo
Services --> Mongo
Services --> Mapbox
Services --> OpenTripMap
Controllers --> Cloudinary
Controllers --> Razorpay
Controllers --> Mail
Controllers --> PDF
```

---

## 📁 Project Structure

```text
WanderSphere/
│
├── controllers/
├── init/
├── middleware/
├── models/
├── public/
│   └── invoices/
├── routes/
├── scripts/
├── utils/
├── views/
├── app.js
├── cloudConfig.js
├── middleware.js
├── schema.js
├── package.json
└── README.md
```

---

## 🔒 Security Features

- Session-based authentication using Passport.js.
- Google OAuth 2.0 authentication.
- Protected routes and authorization middleware.
- Input validation using Joi.
- Razorpay payment signature verification using HMAC SHA-256.
- Password hashing using Passport-Local-Mongoose.
- Secure session management using MongoDB session storage.

---

## 🚀 Core Highlights

- Combines accommodation booking with personalized travel planning.
- Uses geographic validation to ensure discovered attractions belong to the intended destination.
- Generates day-wise itineraries based on user preferences.
- Recommends hotels using budget and itinerary-related travel information.
- Integrates third-party services for geocoding, attraction discovery, payments, and image storage.

---

## 👨‍💻 Project

**WanderSphere** — A full-stack travel accommodation booking and intelligent trip-planning platform.
