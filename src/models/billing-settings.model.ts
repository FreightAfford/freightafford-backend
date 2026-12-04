import { Schema, model } from "mongoose";
import type { IBillingSettings } from "../utils/interface.js";

const bankAccountSchema = new Schema(
  {
    bankName: { type: String, required: true, trim: true },
    accountName: { type: String, required: true, trim: true },
    accountNumber: { type: String, required: true, trim: true },
    currency: { type: String, enum: ["NGN", "USD"], required: true },
  },
  { _id: false },
);

// One record (key "billing") holding the accounts customers pay into.
// Commission invoices copy these when they are generated.
const billingSettingsSchema = new Schema<IBillingSettings>(
  {
    key: { type: String, default: "billing", unique: true },
    bankAccounts: { type: [bankAccountSchema], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

const BillingSettings = model<IBillingSettings>(
  "BillingSettings",
  billingSettingsSchema,
);

export default BillingSettings;
