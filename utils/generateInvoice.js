const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

const generateInvoice = async (booking, listing, user) => {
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

    // Ensure invoice directory exists.
    await fs.promises.mkdir(invoiceDirectory, {
        recursive: true
    });

    const doc = new PDFDocument();
    const output = fs.createWriteStream(invoicePath);

    // Wait until the PDF is completely written.
    await new Promise((resolve, reject) => {
        output.on("finish", resolve);
        output.on("error", reject);
        doc.on("error", reject);

        doc.pipe(output);

        doc.fontSize(22)
            .text(`${listing.title} Invoice`);

        doc.moveDown();

        doc.fontSize(14)
            .text(`Booking ID : ${booking._id}`);

        doc.text(`Guest : ${user.username.split("@")[0]}`);
        doc.text(`Listing : ${listing.title}`);
        doc.text(`Check-In : ${booking.checkIn.toDateString()}`);
        doc.text(`Check-Out : ${booking.checkOut.toDateString()}`);
        doc.text(`Guests : ${booking.guests}`);

        doc.text(
            `Total Paid: INR ${Number(booking.totalPrice).toLocaleString("en-IN")}`
        );

        doc.text(`Payment ID : ${booking.paymentId}`);

        doc.moveDown();

        doc.text("Thank you for booking with WanderSphere!");

        doc.end();
    });

    return invoicePath;
};

module.exports = generateInvoice;
