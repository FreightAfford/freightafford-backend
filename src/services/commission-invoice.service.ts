import axios from "axios";
import Booking from "../models/booking.model.js";
import Invoice from "../models/invoice.model.js";
import {
  buildCommissionInvoicePdf,
  statusLabel,
} from "../templates/pdf/commission-invoice.js";
import type { IFreightRequest, IInvoice, IUser } from "../utils/interface.js";
import { nextInvoiceNumber } from "../utils/invoice-number.js";
import { uploadBufferToCloudinary } from "../utils/upload-to-cloudinary.js";
import cloudinary from "../configurations/cloudinary.configuration.js";
import { getBillingSettings } from "./billing-settings.service.js";
import type { CommissionInvoiceEmail } from "./booking.service.js";
import { getUsdNgnRate, toNaira } from "./exchange-rate.service.js";


export type CommissionInvoiceResult =
  | { status: "created"; invoice: IInvoice; pdf: Buffer }
  | { status: "exists"; invoice: IInvoice }
  | { status: "skipped"; reason: string };

const findExisting = (bookingId: string) =>
  Invoice.findOne({ booking: bookingId, kind: "commission" });

/**
 * Makes the booking's commission invoice: locks in today's USD→NGN rate and
 * the bank details, builds the PDF, stores it in Cloudinary and saves the
 * invoice. Safe to call more than once: a booking only ever gets one.
 * Throws if the rate or the upload fails, so the caller can retry later.
 */
export const generateCommissionInvoice = async (
  bookingId: string,
  // The status being set, when the caller hasn't saved it yet.
  { shipmentStatus }: { shipmentStatus?: string } = {},
): Promise<CommissionInvoiceResult> => {
  const existing = await findExisting(bookingId);
  if (existing) return { status: "exists", invoice: existing };

  const booking = await Booking.findById(bookingId)
    .populate("customer", "fullname email companyName")
    .populate(
      "freightRequest",
      "agreedCommission originPort destinationPort",
    );
  if (!booking) return { status: "skipped", reason: "booking not found" };

  const request = booking.freightRequest as unknown as IFreightRequest;
  const customer = booking.customer as unknown as IUser & {
    companyName?: string;
  };
  const commission = request?.agreedCommission;
  // Requests from before the commission field have nothing to invoice.
  if (typeof commission !== "number" || commission <= 0)
    return { status: "skipped", reason: "no agreed commission" };

  const [rate, billing] = await Promise.all([
    getUsdNgnRate(),
    getBillingSettings(),
  ]);

  const issuedAt = new Date();
  // Commission is due as soon as the shipment sails, which is when this runs.
  const dueDate = issuedAt;
  const invoiceNumber = await nextInvoiceNumber(issuedAt);
  const amountNgn = toNaira(commission, rate.rate);
  const customerName = customer?.fullname ?? booking.customerName;
  const customerEmail = customer?.email ?? booking.customerEmail;

  const snapshot = {
    carrierBookingNumber: booking.carrierBookingNumber,
    shippingLine: booking.shippingLine,
    vessel: booking.vessel,
    sailingDate: booking.sailingDate,
    originPort: request.originPort,
    destinationPort: request.destinationPort,
    shipmentStatus: shipmentStatus ?? booking.status,
  };

  const pdf = await buildCommissionInvoicePdf({
    invoiceNumber,
    issuedAt,
    dueDate,
    customerName,
    companyName: customer?.companyName,
    customerEmail,
    bookingNumber: booking.bookingNumber,
    ...snapshot,
    amountUsd: commission,
    amountNgn,
    exchangeRate: rate,
    bankAccounts: billing.bankAccounts,
  });

  const uploaded = await uploadBufferToCloudinary(pdf, "invoices/commission");

  try {
    const invoice = await Invoice.create({
      kind: "commission",
      invoiceNumber,
      description: `Commission for booking ${booking.bookingNumber} (${statusLabel(snapshot.shipmentStatus).toLowerCase()})`,
      amount: commission,
      amountNgn,
      exchangeRate: rate,
      booking: booking._id,
      bookingNumber: booking.bookingNumber,
      customer: booking.customer._id,
      customerName,
      customerEmail,
      ...snapshot,
      bankAccounts: billing.bankAccounts,
      documentUrl: uploaded.secure_url,
      documentPublicId: uploaded.public_id,
      fileSize: uploaded.bytes,
      dueDate,
    });
    return { status: "created", invoice, pdf };
  } catch (err) {
    // Another update made it first (unique index): keep theirs, drop our PDF.
    if ((err as { code?: number })?.code === 11000) {
      await cloudinary.uploader
        .destroy(uploaded.public_id, { resource_type: uploaded.resource_type })
        .catch(() => undefined);
      const winner = await findExisting(bookingId);
      if (winner) return { status: "exists", invoice: winner };
    }
    throw err;
  }
};

const downloadPdf = async (url: string) => {
  const { data } = await axios.get<ArrayBuffer>(url, {
    responseType: "arraybuffer",
    timeout: 15_000,
  });
  return Buffer.from(data);
};

export const toInvoiceEmail = (
  invoice: IInvoice,
  pdf: Buffer,
): CommissionInvoiceEmail => ({
  invoiceNumber: invoice.invoiceNumber,
  amountUsd: invoice.amount,
  amountNgn: invoice.amountNgn!,
  rate: invoice.exchangeRate!.rate,
  dueDate: invoice.dueDate,
  bankAccounts: invoice.bankAccounts ?? [],
  pdf,
});

/**
 * For an in-transit email: the booking's commission invoice (made now if
 * needed) with its PDF, or null when there is nothing to send: no
 * commission, already emailed, or generation failed. Never throws; a failure
 * is logged and the daily job tries again.
 */
export const prepareCommissionInvoiceEmail = async (
  bookingId: string,
  opts: { shipmentStatus?: string } = {},
): Promise<{ invoice: IInvoice; email: CommissionInvoiceEmail } | null> => {
  try {
    const result = await generateCommissionInvoice(bookingId, opts);
    if (result.status === "skipped" || result.invoice.sentAt) return null;
    const pdf =
      result.status === "created"
        ? result.pdf
        : await downloadPdf(result.invoice.documentUrl);
    return { invoice: result.invoice, email: toInvoiceEmail(result.invoice, pdf) };
  } catch (err) {
    console.error(
      `[commission-invoice] Booking ${bookingId}: ${err instanceof Error ? err.message : JSON.stringify(err)}`,
    );
    return null;
  }
};

export const markCommissionInvoiceSent = (invoiceId: unknown) =>
  Invoice.updateOne({ _id: invoiceId }, { sentAt: new Date() }).catch((err) =>
    console.error("[commission-invoice] Marking sent failed:", err),
  );
