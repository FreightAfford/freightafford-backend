import Booking from "../models/booking.model.js";
import FreightRequest from "../models/freight.model.js";
import Invoice from "../models/invoice.model.js";
import { sendCommissionInvoiceEmail } from "../services/booking.service.js";
import {
  markCommissionInvoiceSent,
  prepareCommissionInvoiceEmail,
} from "../services/commission-invoice.service.js";
import type { IUser } from "../utils/interface.js";

// Statuses that mean the shipment has sailed.
const SAILED = ["in_transit", "arrived", "delivered"];

/**
 * Catches commission invoices the in-transit email couldn't carry: the rate
 * or the upload failed, the email failed, or Maersk jumped straight to
 * "arrived". Makes any missing invoice and emails each unsent one on its own.
 * Only bookings whose request has an agreed commission, so bookings from
 * before the feature are never invoiced.
 */
export const sendPendingCommissionInvoices = async () => {
  const [requests, sent] = await Promise.all([
    FreightRequest.find(
      { agreedCommission: { $gt: 0 }, booking: { $ne: null } },
      { booking: 1 },
    ).lean(),
    Invoice.find(
      { kind: "commission", sentAt: { $exists: true } },
      { booking: 1 },
    ).lean(),
  ]);
  const done = new Set(sent.map((i) => String(i.booking)));
  const candidates = requests
    .map((r) => String(r.booking))
    .filter((id) => !done.has(id));
  if (!candidates.length) {
    console.log("[commission-invoice] Nothing to send.");
    return { sent: 0, failed: 0 };
  }

  const bookings = await Booking.find({
    _id: { $in: candidates },
    status: { $in: SAILED },
  }).populate("customer", "fullname email");

  let sentCount = 0;
  let failed = 0;
  for (const booking of bookings) {
    const ready = await prepareCommissionInvoiceEmail(booking._id.toString());
    if (!ready) {
      failed++;
      continue;
    }
    const customer = booking.customer as unknown as IUser;
    const { error } = await sendCommissionInvoiceEmail(
      customer?.email ?? booking.customerEmail,
      customer?.fullname ?? booking.customerName,
      booking.bookingNumber,
      ready.email,
    );
    if (error) {
      failed++;
      console.error(
        `[commission-invoice] Email failed for booking ${booking.bookingNumber}: ${JSON.stringify(error)}`,
      );
      continue;
    }
    await markCommissionInvoiceSent(ready.invoice._id);
    sentCount++;
  }

  console.log(
    `[commission-invoice] Checked ${bookings.length}, sent ${sentCount}, failed ${failed}.`,
  );
  return { sent: sentCount, failed };
};
