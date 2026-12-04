import { Schema, model } from "mongoose";
const invoiceSchema = new Schema({
    invoiceNumber: {
        type: String,
        required: true,
        unique: true,
    },
    // "manual": a PDF an admin uploaded. "commission": generated when the
    // booking first goes in transit. Older invoices have no kind (manual).
    kind: {
        type: String,
        enum: ["manual", "commission"],
        default: "manual",
        index: true,
    },
    description: { type: String, required: true },
    amount: { type: Number, required: true },
    booking: {
        type: Schema.Types.ObjectId,
        ref: "Booking",
        required: true,
        index: true,
    },
    bookingNumber: { type: String, required: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    customer: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    uploadedBy: {
        type: Schema.Types.ObjectId,
        ref: "User", // admin; generated invoices have none
        required: function () {
            return this.kind !== "commission";
        },
    },
    // ── Commission invoices only. Copied in when generated, so later changes
    // to the booking, the rate or the bank details don't alter an issued
    // invoice. `amount` is the commission in USD.
    amountNgn: { type: Number, min: 0 },
    exchangeRate: {
        rate: Number, // naira per US dollar
        rateDate: Date,
        source: String,
        stale: Boolean,
    },
    carrierBookingNumber: String,
    shippingLine: String,
    vessel: String,
    sailingDate: Date,
    originPort: String,
    destinationPort: String,
    shipmentStatus: String, // booking status when the invoice was generated
    // When the customer was emailed the invoice. Unset means the daily job
    // still has to send it.
    sentAt: Date,
    bankAccounts: {
        type: [
            {
                _id: false,
                bankName: String,
                accountName: String,
                accountNumber: String,
                currency: String,
            },
        ],
        default: undefined,
    },
    documentUrl: {
        type: String,
        required: true,
    },
    documentPublicId: {
        type: String,
        required: true,
    },
    fileSize: {
        type: Number,
        required: true,
    },
    status: {
        type: String,
        enum: ["pending", "paid", "overdue", "awaiting_verification", "rejected"],
        default: "pending",
        index: true,
    },
    dueDate: {
        type: Date,
        required: true,
    },
    paidAt: Date,
    paymentReference: String,
    paymentProofUrl: String,
    verifiedBy: {
        type: Schema.Types.ObjectId,
        ref: "User",
    },
}, { timestamps: true });
// At most one commission invoice per booking, even if two in-transit updates
// race each other.
invoiceSchema.index({ booking: 1 }, {
    unique: true,
    partialFilterExpression: { kind: "commission" },
    name: "one_commission_invoice_per_booking",
});
const Invoice = model("Invoice", invoiceSchema);
export default Invoice;
//# sourceMappingURL=invoice.model.js.map