
const nodemailer = require("nodemailer");
const fs = require("fs");

// =========================
// 1. Email Configuration
// =========================

if (
    !process.env.EMAIL_USER ||
    !process.env.EMAIL_PASSWORD
) {
    throw new Error("Email credentials are missing");
}

const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASSWORD
    }
});

// =========================
// 2. HTML Escape Helper
// =========================

const escapeHtml = (value) => {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[char];
    });
};

// =========================
// 3. Send Booking Email
// =========================

const sendBookingEmail = async ({
    to,
    listingTitle,
    checkIn,
    checkOut,
    guests,
    totalPrice,
    paymentId,
    invoicePath
}) => {

    if (
        !to ||
        !listingTitle ||
        !checkIn ||
        !checkOut ||
        !invoicePath
    ) {
        throw new Error("Missing booking email details");
    }

    if (
        !Number.isFinite(Number(totalPrice)) ||
        Number(totalPrice) < 0
    ) {
        throw new Error("Invalid booking payment amount");
    }

    // Verify invoice exists.
    await fs.promises.access(invoicePath, fs.constants.R_OK);

    const safeTitle = escapeHtml(listingTitle);

    const bookingReference = paymentId
        ? `WS-${String(paymentId).slice(-8)}`
        : "Not available";

    const mailOptions = {

        from: process.env.EMAIL_USER,

        to,

        subject: `Booking Confirmed - ${String(listingTitle).replace(/[\r\n]/g, " ").slice(0, 150)} 🎉`,

        html: `
            <h2>Booking Confirmed!</h2>

            <p>Your booking has been successfully confirmed.</p>

            <hr>

            <h3>${safeTitle}</h3>

            <p><b>Check-in:</b> ${new Date(checkIn).toLocaleDateString("en-IN")}</p>

            <p><b>Check-out:</b> ${new Date(checkOut).toLocaleDateString("en-IN")}</p>

            <p><b>Guests:</b> ${escapeHtml(guests)}</p>

            <p><b>Total Paid:</b> ₹${Number(totalPrice).toLocaleString("en-IN")}</p>

            <p><b>Booking Reference:</b> ${escapeHtml(bookingReference)}</p>

            <br>

            <p>
                If you have any special requests or need assistance before your arrival,
                please feel free to contact us at +91 7997760061 or
                <a href="mailto:waandersphhere@gmail.com">
                    waandersphhere@gmail.com
                </a>
            </p>

            <p>
                We look forward to hosting you and making your stay a memorable experience.
            </p>

            <p>
                Thank you for choosing WanderSphere ❤️
            </p>

            <p>
                Kind regards,<br>
                The WanderSphere Team
            </p>

            <hr>

            <p style="font-size:12px;color:#666;">
                This is an automated booking confirmation email from WanderSphere.
                Please keep this email for your records.
            </p>
        `,

        attachments: [
            {
                filename: "WanderSphere-Invoice.pdf",
                path: invoicePath
            }
        ]
    };

    try {

        const info = await transporter.sendMail(mailOptions);

        console.log(
            "Booking confirmation email sent:",
            info.messageId
        );

        return info;

    } catch (error) {

        console.error(
            "Email confirmation error:",
            error.message
        );

        throw error;
    }
};

module.exports = sendBookingEmail;
