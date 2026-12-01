
const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");
const { pipeline } = require("stream/promises");

const generateInvoice = async (booking, listing, user) => {

    // =========================
    // 1. Input Validation
    // =========================

    if (!booking?._id || !listing?.title || !user) {
        throw new Error("Invalid invoice generation data");
    }

    if (
        !booking.checkIn ||
        !booking.checkOut ||
        !Number.isFinite(Number(booking.totalPrice))
    ) {
        throw new Error("Invalid booking details for invoice");
    }

    // =========================
    // 2. Invoice Paths
    // =========================

    const invoiceName = `invoice-${booking._id}.pdf`;

    const invoiceDirectory = path.join(
        __dirname,
        "..",
        "public",
        "invoices"
    );

    const invoicePath = path.join(
        invoiceDirectory,
        invoiceName
    );

    await fs.promises.mkdir(invoiceDirectory, {
        recursive: true
    });

    // =========================
    // 3. Generate PDF
    // =========================

    const doc = new PDFDocument();

    const output = fs.createWriteStream(invoicePath);

    try {

        const writePromise = pipeline(doc, output);

        const guestName = user.username
            ? user.username.split("@")[0]
            : "Guest";

        doc.fontSize(22)
            .text(`${listing.title} Invoice`);

        doc.moveDown();

        doc.fontSize(14)
            .text(`Booking ID : ${booking._id}`);

        doc.text(`Guest : ${guestName}`);

        doc.text(`Listing : ${listing.title}`);

        doc.text(
            `Check-In : ${new Date(booking.checkIn).toDateString()}`
        );

        doc.text(
            `Check-Out : ${new Date(booking.checkOut).toDateString()}`
        );

        doc.text(`Guests : ${booking.guests}`);

        doc.text(
            `Total Paid: INR ${Number(booking.totalPrice).toLocaleString("en-IN")}`
        );

        doc.text(`Payment ID : ${booking.paymentId || "N/A"}`);

        doc.moveDown();

        doc.text("Thank you for booking with WanderSphere!");

        doc.end();

        await writePromise;

        return invoicePath;

    } catch (error) {

        // Remove incomplete invoice if generation fails.
        try {
            await fs.promises.unlink(invoicePath);
        } catch (cleanupError) {
            if (cleanupError.code !== "ENOENT") {
                console.error(
                    "Invoice cleanup error:",
                    cleanupError.message
                );
            }
        }

        console.error(
            "Invoice Generation Error:",
            error.message
        );

        throw new Error(
            "Unable to generate booking invoice",
            { cause: error }
        );
    }
};

module.exports = generateInvoice;
