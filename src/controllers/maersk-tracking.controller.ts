import type { NextFunction, Response } from "express";
import AppError from "../errors/app.error.js";
import {
  deriveShipmentSummary,
  getShipmentEvents,
  type ShipmentEvent,
  type TrackingReference,
} from "../integrations/maersk/tracking.client.js";
import Booking from "../models/booking.model.js";
import { isValidContainer } from "../utils/container.js";
import {
  fetchBookingEvents,
  syncBookingWithMaersk,
} from "../services/maersk-sync.service.js";
import type {
  AuthenticateRequest,
  IFreightRequest,
} from "../utils/interface.js";
import { findBookingForUser } from "./booking.controller.js";

// Internal document steps customers don't need to see
const HIDDEN_CODES = new Set(["DRFT", "PENA"]);

// AUTHENTICATED: Live Maersk Track & Trace events for a booking.
// Customers only see their own bookings (same rule as getSingleBooking).
export const getBookingMaerskEvents = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const booking = await findBookingForUser(String(req.params.id), req.user!);
  if (!booking) return next(new AppError("Booking not found", 404));

  if (booking.shippingLine !== "Maersk")
    return next(
      new AppError("Live tracking is only available for Maersk shipments", 404),
    );

  await booking.populate(
    "freightRequest",
    "originPortCode destinationPortCode",
  );
  const request = booking.freightRequest as unknown as IFreightRequest | null;

  const { reference, events } = await fetchBookingEvents(booking);
  const summary = deriveShipmentSummary(events, {
    polCode: request?.originPortCode,
    podCode: request?.destinationPortCode,
  });

  // Save what Maersk reports (status, dates, vessel) so the booking matches
  // the timeline being shown. A failure here mustn't hide the timeline.
  let bookingStatus = booking.status;
  if (events.length) {
    try {
      const synced = await syncBookingWithMaersk(booking._id.toString(), {
        prefetched: { reference, events },
      });
      if (synced.booking) bookingStatus = synced.booking.status;
    } catch (err) {
      console.error(
        `[maersk-sync] Applying live tracking failed for booking ${booking.bookingNumber}:`,
        err,
      );
    }
  }

  res.status(200).json({
    status: "success",
    data: {
      reference,
      events: events.filter((e) => !HIDDEN_CODES.has(e.code)),
      summary,
      bookingStatus,
    },
  });
};

// What to ask Maersk for a typed number that isn't one of our bookings.
// Container numbers have a fixed shape; anything else could be a carrier
// booking number or a B/L number, so both are tried.
const maerskLookups = (ref: string): TrackingReference[] =>
  isValidContainer(ref)
    ? [{ equipmentReference: ref }]
    : [
        { carrierBookingReference: ref },
        { transportDocumentReference: ref },
      ];

// AUTHENTICATED (verified): Track & Trace by any number — our booking number,
// carrier booking number, B/L number or container number. Any shipment on
// our Maersk account can be tracked; the booking itself is only linked for
// its owner and staff.
export const searchShipment = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const typed = String(req.query.ref ?? "").trim().toUpperCase();
  const ref = typed.replace(/[^A-Z0-9]/g, "");
  if (ref.length < 6 || ref.length > 30)
    return next(
      new AppError(
        "Enter a booking, B/L or container number to track a shipment.",
        400,
      ),
    );

  // FA-2026-123456 typed without its dashes
  const ourNumber = /^FA\d{10}$/.test(ref)
    ? `FA-${ref.slice(2, 6)}-${ref.slice(6)}`
    : typed;

  const booking = await Booking.findOne({
    $or: [
      { bookingNumber: { $in: [typed, ourNumber] } },
      { carrierBookingNumber: { $in: [typed, ref] } },
      { containers: ref },
    ],
  }).populate("freightRequest", "originPortCode destinationPortCode");

  if (booking && booking.shippingLine && booking.shippingLine !== "Maersk")
    return next(
      new AppError("Live tracking is only available for Maersk shipments.", 404),
    );

  let reference: string | null = null;
  let events: ShipmentEvent[] = [];

  if (booking) {
    ({ reference, events } = await fetchBookingEvents(booking));
  } else {
    for (const lookup of maerskLookups(ref)) {
      events = await getShipmentEvents(lookup);
      if (events.length) {
        reference = ref;
        break;
      }
    }
  }

  if (!events.length)
    return next(
      new AppError(
        booking
          ? "Maersk has no tracking events for this shipment yet. Check back once it's confirmed."
          : "We couldn't find a shipment with that number. Only Maersk shipments booked through Freight Afford can be tracked here.",
        404,
      ),
    );

  const request = booking?.freightRequest as unknown as IFreightRequest | null;
  const summary = deriveShipmentSummary(events, {
    polCode: request?.originPortCode,
    podCode: request?.destinationPortCode,
  });

  const user = req.user!;
  const canOpen =
    !!booking &&
    (user.role !== "customer" || booking.customer.equals(user._id));

  res.status(200).json({
    status: "success",
    data: {
      reference,
      events: events.filter((e) => !HIDDEN_CODES.has(e.code)),
      summary,
      booking: canOpen
        ? {
            id: booking._id,
            bookingNumber: booking.bookingNumber,
            status: booking.status,
          }
        : null,
    },
  });
};

// STAFF: Sync one booking with Maersk now (dates, vessel, status)
export const syncBookingMaersk = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const { outcome, booking, message } = await syncBookingWithMaersk(
    String(req.params.id),
  );

  if (!booking) return next(new AppError("Booking not found", 404));
  if (outcome === "skipped")
    return next(
      new AppError("Only active Maersk bookings can be synced", 400),
    );
  if (outcome === "error")
    return next(
      new AppError(
        message ??
          "Live tracking is temporarily unavailable. Please try again shortly.",
        503,
      ),
    );

  res.status(200).json({ status: "success", outcome, data: booking });
};
