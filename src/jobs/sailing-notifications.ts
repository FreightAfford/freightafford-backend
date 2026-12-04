import moment from "moment";
import { createTrackingEvent } from "../controllers/tracking.controller.js";
import Booking from "../models/booking.model.js";
import {
  markCommissionInvoiceSent,
  prepareCommissionInvoiceEmail,
} from "../services/commission-invoice.service.js";
import {
  sendSailingReminderNotification,
  sendShipmentStatusUpdate,
} from "../services/booking.service.js";
import type { IFreightRequest, IUser } from "../utils/interface.js";

export const autoTransitSailedBookings = async () => {
  const endOfDay = moment().endOf("day").toDate();

  // Find every confirmed booking whose sailing date is today or already past,
  // and move it to "in transit". Using `<= end of today` (rather than a single
  // same-day window) makes the job self-healing: if the cron missed a day
  // (deploy, restart, downtime), past-due bookings are still picked up on the
  // next run instead of being stuck in "confirmed" forever.
  // Maersk bookings are skipped: live tracking moves them on the real
  // departure instead of the planned date. This job only covers carriers
  // without tracking.
  const bookings = await Booking.find({
    sailingDate: { $lte: endOfDay },
    status: "confirmed",
    shippingLine: { $ne: "Maersk" },
  })
    .populate("customer", "fullname email")
    .populate(
      "freightRequest",
      "originPort destinationPort originPortCode destinationPortCode",
    );

  if (!bookings.length) {
    console.log("[autoTransit] No bookings to transition today.");
    return;
  }

  const results = await Promise.allSettled(
    bookings.map(async (booking) => {
      const customer = booking.customer as unknown as IUser;

      //   1. Update booking status to "in transit"
      booking.status = "in_transit";
      await booking.save();

      //   2. Send the same email that manual flow already uses, with the
      //      commission invoice made on sailing
      const commissionInvoice = await prepareCommissionInvoiceEmail(
        booking._id.toString(),
      );
      const { error } = await sendShipmentStatusUpdate(
        customer.email,
        customer.fullname,
        booking.bookingNumber,
        "in transit",
        {
          originPort: (booking.freightRequest as any)?.originPort,
          destinationPort: (booking.freightRequest as any)?.destinationPort,
          originPortCode: (booking.freightRequest as any)?.originPortCode,
          destinationPortCode: (booking.freightRequest as any)?.destinationPortCode,
          vessel: booking.vessel,
          eta: booking.eta,
        },
        commissionInvoice?.email,
      );

      if (error) {
        console.error(
          `[autoTransit] Email failed for booking ${booking.bookingNumber}: ${error}`,
        );
      } else if (commissionInvoice) {
        await markCommissionInvoiceSent(commissionInvoice.invoice._id);
      }

      //   3. Create a tracking event for the status change
      await createTrackingEvent({
        bookingId: booking._id.toString(),
        event: "in_transit",
        description:
          "Shipment automatically marked in transit on sailing date.",
        location: {
          originPort: (booking.freightRequest as any)?.originPort ?? "",
          destinationPort:
            (booking.freightRequest as any)?.destinationPort ?? "",
        },
        userId: "system",
      });
    }),
  );

  const failed = results.filter((r) => r.status === "rejected");
  console.error(
    `[autoTransit] Processed: ${bookings.length}, Failed: ${failed.length}`,
  );
};

export const sendSailingReminders = async () => {
  const reminderDate = moment().add(7, "days");
  const startOfDay = reminderDate.clone().startOf("day").toDate();
  const endOfDay = reminderDate.clone().endOf("day").toDate();

  const bookings = await Booking.find({
    status: { $in: ["confirmed", "awaiting_confirmation"] },
    sailingDate: { $gte: startOfDay, $lte: endOfDay },
  })
    .populate("customer", "fullname email")
    .populate(
      "freightRequest",
      "originPort destinationPort originPortCode destinationPortCode",
    );

  if (!bookings.length) {
    console.log("[sailingReminder] No reminders to send today.");
    return;
  }

  const results = await Promise.allSettled(
    bookings.map(async (booking) => {
      const customer = booking.customer as unknown as IUser;
      const request = booking.freightRequest as unknown as IFreightRequest;

      const { error } = await sendSailingReminderNotification(
        customer.email,
        customer.fullname,
        booking.bookingNumber,
        booking.shippingLine ?? "",
        booking.vessel ?? "",
        request?.originPort ?? "",
        request?.destinationPort ?? "",
        booking.sailingDate!,
        {
          originPortCode: request?.originPortCode,
          destinationPortCode: request?.destinationPortCode,
        },
      );

      if (error) {
        console.error(
          `[sailingReminder] Email failed for booking ${booking.bookingNumber}:`,
          error,
        );
      }
    }),
  );

  const failed = results.filter((r) => r.status === "rejected");
  console.log(
    `[sailingReminder] Reminders sent: ${bookings.length}, Failed: ${failed.length}`,
  );
};
