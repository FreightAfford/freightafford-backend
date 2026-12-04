import type { Types } from "mongoose";
import BillingSettings from "../models/billing-settings.model.js";
import type { IBankAccount as BankAccount } from "../utils/interface.js";

// Used until an admin saves the billing settings for the first time.
export const DEFAULT_BANK_ACCOUNTS: BankAccount[] = [
  {
    bankName: "Providus Bank",
    accountName: "EWEBAL INTERNATIONAL NIG LTD",
    accountNumber: "1305717882",
    currency: "NGN",
  },
];

export const getBillingSettings = async () => {
  const settings = await BillingSettings.findOne({ key: "billing" })
    .populate("updatedBy", "fullname")
    .lean();

  return {
    bankAccounts: settings?.bankAccounts?.length
      ? (settings.bankAccounts as BankAccount[])
      : DEFAULT_BANK_ACCOUNTS,
    updatedAt: settings?.updatedAt ?? null,
    updatedBy: settings?.updatedBy ?? null,
  };
};

export const saveBillingSettings = async (
  bankAccounts: BankAccount[],
  userId: Types.ObjectId | string,
) => {
  await BillingSettings.findOneAndUpdate(
    { key: "billing" },
    { bankAccounts, updatedBy: userId },
    { upsert: true, runValidators: true },
  );
  return getBillingSettings();
};
