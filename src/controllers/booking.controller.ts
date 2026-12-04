import type { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import AppError from "../errors/app.error.js";
import { VESSEL_IMO_REGEX } from "../integrations/maersk/vessels.client.js";
import Booking from "../models/booking.model.js";
import FreightRequest from "../models/freight.model.js";
import {
  sendBookingScheduleNotification,
  sendContainerNumbersNotification,
  sendShipmentStatusUpdate,
} from "../services/booking.service.js";
import {
  markCommissionInvoiceSent,
  prepareCommissionInvoiceEmail,
} from "../services/commission-invoice.service.js";
import { syncBookingWithMaersk } from "../services/maersk-sync.service.js";
import ApiFeatures from "../utils/api-features.js";
import {
  canModifyContainers,
  normalizeContainers,
  validateContainers,
} from "../utils/container.js";
import type {
  AuthenticateRequest,
  IFreightRequest,
  IUser,
} from "../utils/interface.js";
import { allowedBookingFilters } from "../utils/whitelists.js";
import { createTrackingEvent } from "./tracking.controller.js";

export const getMyBookings = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const baseFilter = { customer: req.user!._id };

  const totalAll = await Booking.countDocuments(baseFilter);

  const countFeatures = new ApiFeatures(Booking.find(baseFilter), req.query)
    .filter(allowedBookingFilters)
    .search([
      "bookingNumber",
      "shippingLine",
      "status",
      "carrierBookingNumber",
      "vessel",
    ]);

  const total = await countFeatures.query.countDocuments();

  const baseQuery = Booking.find(baseFilter).populate(
    "freightRequest",
    "status commodity originPort destinationPort originPortCode destinationPortCode containerSize containerQuantity",
  );

  const features = new ApiFeatures(baseQuery, req.query)
    .filter(allowedBookingFilters)
    .search([
      "bookingNumber",
      "shippingLine",
      "status",
      "carrierBookingNumber",
      "vessel",
    ])
    .sort()
    .limitFields()
    .paginate();

  const bookings = await features.query;

  res.status(200).json({
    status: "success",
    results: bookings.length,
    total,
    totalAll,
    page: Number(req.query.page || 1),
    data: bookings,
  });
};

// ADMIN: Get All Bookings
export const getAllBookings = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const baseFilter = {};

  const totalAll = await Booking.countDocuments(baseFilter);

  const countFeatures = new ApiFeatures(Booking.find(baseFilter), req.query)
    .filter(allowedBookingFilters)
    .search([
      "bookingNumber",
      "shippingLine",
      "status",
      "customerName",
      "customerEmail",
      "carrierBookingNumber",
      "vessel",
    ]);

  const total = await countFeatures.query.countDocuments();

  const baseQuery = Booking.find(baseFilter)
    .populate(
      "freightRequest",
      "status commodity originPort destinationPort originPortCode destinationPortCode containerSize containerQuantity",
    )
    .populate("customer", "fullname companyName");

  const features = new ApiFeatures(baseQuery, req.query)
    .filter(allowedBookingFilters)
    .search([
      "bookingNumber",
      "shippingLine",
      "status",
      "customerName",
      "customerEmail",
      "carrierBookingNumber",
      "vessel",
    ])
    .sort()
    .limitFields()
    .paginate();

  const bookings = await features.query;

  res.status(200).json({
    status: "success",
    results: bookings.length,
    total,
    totalAll,
    page: Number(req.query.page) || 1,
    data: bookings,
  });
};

// Customers can only reach their own bookings; staff can reach any.
// Returns null for both "missing" and "not yours" so ids can't be probed.
export const findBookingForUser = async (id: string, user: IUser) => {
  if (!Types.ObjectId.isValid(id)) return null;
  const filter =
    user.role === "customer" ? { _id: id, customer: user._id } : { _id: id };
  return Booking.findOne(filter);
};

export const getSingleBooking = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const owned = await findBookingForUser(String(req.params.id), req.user!);
  if (!owned) return next(new AppError("Booking not found", 404));

  const booking = await owned.populate([
    { path: "customer", select: "fullname email companyName" },
    { path: "freightRequest" },
  ]);

  res.status(200).json({ status: "success", data: booking });
};

// ADMIN: Update Shipping Details
export const updateBookingShipping = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const { shippingLine, vessel, vesselImo, sailingDate, carrierBookingNumber } =
    req.body;
  const booking = await Booking.findById(req.params.id).populate(
    "customer",
    "email fullname",
  );

  if (!booking) return next(new AppError("Booking not found", 404));
  const customer = booking.customer as unknown as IUser;

  // Saving the form unchanged shouldn't email the customer again
  const detailsChanged =
    booking.shippingLine !== shippingLine ||
    booking.vessel !== vessel ||
    booking.carrierBookingNumber !== carrierBookingNumber ||
    new Date(booking.sailingDate ?? 0).getTime() !==
      new Date(sailingDate ?? 0).getTime();
  const hadShippingDetails = !!(booking.vessel || booking.sailingDate);

  booking.shippingLine = shippingLine;
  booking.vessel = vessel;
  // Only set when picked from the Maersk suggestions; a typed name clears it
  booking.vesselImo = VESSEL_IMO_REGEX.test(String(vesselImo ?? ""))
    ? String(vesselImo)
    : undefined;
  booking.sailingDate = sailingDate;
  booking.carrierBookingNumber = carrierBookingNumber;

  if (detailsChanged) {
    // Looked up separately so the response keeps an unpopulated freightRequest
    const route = await FreightRequest.findById(
      booking.freightRequest,
      "originPort destinationPort originPortCode destinationPortCode",
    ).lean();

    const { error } = await sendBookingScheduleNotification(
      customer.email,
      customer.fullname,
      carrierBookingNumber,
      shippingLine,
      vessel,
      booking.sailingDate,
      undefined,
      {
        ...route,
        bookingNumber: booking.bookingNumber,
        eta: booking.eta,
        isUpdate: hadShippingDetails,
      },
    );

    if (error)
      return next(
        new AppError("Unable to send booking schedule notification", 400),
      );
  }

  await booking.save();

  // Pull real dates from Maersk straight away rather than waiting for the cron
  if (booking.shippingLine === "Maersk")
    syncBookingWithMaersk(booking._id.toString()).catch((err) =>
      console.error("[maersk-sync] Sync after shipping update failed:", err),
    );

  res.status(200).json({
    status: "success",
    message: "Booking details updated sent to client.",
    data: booking,
  });
};

// ADMIN: Update Booking Status
export const updateBookingStatus = async (
  req: AuthenticateRequest,
  res: Response,
  next: NextFunction,
) => {
  const { status } = req.body;

  const booking = await Booking.findById(req.params.id)
    .populate("customer", "email fullname")
    .populate(
      "freightRequest",
      "originPort destinationPort originPortCode destinationPortCode",
    );

  if (!booking) return next(new AppError("Booking not found", 404));

  const allowedTransitions: Record<string, string[]> = {
    awaiting_confirmation: ["confirmed", "cancelled"],
    confirmed: ["in_transit", "cancelled"],
    in_transit: ["arrived", "cancelled"],
    arrived: ["delivered", "cancelled"],
    delivered: [],
    cancelled: [],
  };

  const currentStatus = booking.status;
  const validNextStatuses = allowedTransitions[currentStatus];

  if (!validNextStatuses?.includes(status))
    return next(
      new AppError(
        `Invalid status transition from "${currentStatus}" to "${status}"`,
        400,
      ),
    );

  const request = booking.freightRequest as unknown as IFreightRequest;

  const customer = booking.customer as unknown as IUser;

  // Sailing makes the commission invoice, which goes with this email.
  const commissionInvoice =
    status === "in_transit"
      ? await prepareCommissionInvoiceEmail(booking._id.toString(), {
          shipmentStatus: status,
        })
      : null;

  const { error } = await sendShipmentStatusUpdate(
    customer.email,
    customer.fullname,
    booking.bookingNumber,
    status,
    {
      originPort: request?.originPort,
      destinationPort: request?.destinationPort,
      originPortCode: request?.originPortCode,
      destinationPortCode: request?.destinationPortCode,
      vessel: booking.vessel,
      eta: booking.eta,
    },
    commissionInvoice?.email,
  );

  if (error)
    return next(new AppError("Booking status Notification email failed", 400));

  if (commissionInvoice)
    await markCommissionInvoiceSent(commissionInvoice.invoice._id);

  await createTrackingEvent({
    bookingId: booking._id.toString(),
    event: status,
    description: `Shipment status updated to ${status}`,
    location: {
      originPort: request.originPort,
      destinationPort: request.destinationPort,
    },
    userId: req.user!._id.toString(),
  });

  res.status(200).json({
    status: "success",
    message: "Booking status updated",
    data: booking,
  });
};

export const addContainers = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const { bookingId } = req.params;
  let { containers } = req.body;

  if (!Array.isArray(containers) || containers.length === 0)
    return next(new AppError("Containers are required", 400));

  containers = normalizeContainers(containers);

  if (!validateContainers(containers))
    return next(new AppError("Invalid container format", 400));

  const booking = await Booking.findById(bookingId);

  if (!booking) return next(new AppError("Booking not found", 404));

  if (!canModifyContainers(booking.status))
    return next(
      new AppError(
        `Cannot modify containers when booking is '${booking.status}'`,
        403,
      ),
    );

  const existing = booking.containers || [];

  const merged = normalizeContainers([...existing, ...containers]);

  booking.containers = merged;

  await booking.save();

  res.status(200).json({
    status: "success",
    message: "Containers added successfully",
    containers: booking.containers,
  });
};

export const removeContainers = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const { bookingId } = req.params;
  let { containers } = req.body;

  if (!Array.isArray(containers) || containers.length === 0)
    return next(new AppError("Containers are required", 400));

  containers = normalizeContainers(containers);

  const booking = await Booking.findById(bookingId);

  if (!booking) return next(new AppError("Booking not found", 404));

  if (!canModifyContainers(booking.status))
    return next(
      new AppError(
        `Cannot modify containers when booking is '${booking.status}'`,
        403,
      ),
    );

  booking.containers = (booking.containers || []).filter(
    (c) => !containers.includes(c),
  );

  await booking.save();

  res.status(200).json({
    status: "success",
    message: "Containers removed successfully",
    containers: booking.containers,
  });
};

export const replaceContainers = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const { bookingId } = req.params;
  let { containers } = req.body;

  if (!Array.isArray(containers) || containers.length === 0)
    return next(new AppError("Containers are required", 400));

  containers = normalizeContainers(containers);

  if (!validateContainers(containers))
    return next(new AppError("Invalid container format", 400));

  const booking = await Booking.findById(bookingId)
    .populate("customer", "fullname email")
    .populate(
      "freightRequest",
      "originPort destinationPort originPortCode destinationPortCode",
    );

  if (!booking) return next(new AppError("Booking not found", 404));

  if (!canModifyContainers(booking.status)) {
    return res.status(403).json({
      message: `Cannot modify containers when booking is '${booking.status.replace("_", " ").toUpperCase()}'`,
    });
  }

  booking.containers = containers;

  const customer = booking.customer as unknown as IUser;

  const request = booking.freightRequest as unknown as IFreightRequest;

  const { error } = await sendContainerNumbersNotification(
    customer.email,
    customer.fullname,
    booking.bookingNumber,
    request.originPort,
    request.destinationPort,
    booking.containers,
    {
      originPortCode: request.originPortCode,
      destinationPortCode: request.destinationPortCode,
    },
  );

  if (error)
    return next(
      new AppError("Unable to update container manifest. Try again.", 400),
    );

  await booking.save();

  res.status(200).json({
    status: "success",
    message: "Containers updated successfully",
    containers: booking.containers,
  });
};
