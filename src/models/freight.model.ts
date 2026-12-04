import { Schema, model } from "mongoose";
import type { IFreightRequest } from "../utils/interface.js";

const freightRequestSchema = new Schema<IFreightRequest>(
  {
    customer: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
    },
    originPort: { type: String, required: true, trim: true, lowercase: true },
    destinationPort: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    // UN/LOCODEs resolved via the Maersk Locations API. Optional so legacy
    // free-text requests remain valid; new requests always set them.
    originPortCode: {
      type: String,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{2}[A-Z2-9]{3}$/,
      index: true,
    },
    destinationPortCode: {
      type: String,
      trim: true,
      uppercase: true,
      match: /^[A-Z]{2}[A-Z2-9]{3}$/,
      index: true,
    },
    commodity: { type: String, required: true, trim: true, lowercase: true },
    // Maersk commodity classification code. Optional so legacy free-text
    // requests remain valid; new requests always set it.
    commodityCode: {
      type: String,
      trim: true,
      match: /^\d{6}$/,
      index: true,
    },
    cargoWeight: { type: Number, required: true, min: 0 },
    cargoReadyDate: { type: Date, required: true },
    // No longer asked for on the request form; kept for older requests and
    // counter offers.
    proposedPrice: { type: Number, min: 0 },
    // Commission agreed with Freightafford for this destination, in USD for
    // the whole shipment. Required on new requests; older ones don't have it.
    agreedCommission: { type: Number, min: 0 },
    notes: { type: String, trim: true },
    adminCounterPrice: { type: Number, min: 0 },
    counterReason: { type: String, trim: true },
    rejectionReason: { type: String, trim: true },
    status: {
      type: String,
      enum: ["pending", "countered", "accepted", "rejected", "expired"],
      default: "pending",
      index: true,
    },
    containerSize: {
      type: String,
      enum: ["20ft Std", "40ft Std", "40ft HC", "45ft HC"],
      required: true,
    },
    containerQuantity: { type: Number, required: true, min: 1 },
    batchId: { type: String, index: true, default: null },
    batchSize: { type: Number, min: 1 },
    adminActionAt: Date,
    customerDecisionAt: Date,
  },
  { timestamps: true },
);

const FreightRequest = model<IFreightRequest>(
  "FreightRequest",
  freightRequestSchema,
);

export default FreightRequest;
