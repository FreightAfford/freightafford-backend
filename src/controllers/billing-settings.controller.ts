import type { Response } from "express";
import {
  getBillingSettings,
  saveBillingSettings,
} from "../services/billing-settings.service.js";
import { getUsdNgnRate } from "../services/exchange-rate.service.js";
import type { AuthenticateRequest } from "../utils/interface.js";

// STAFF: The bank accounts printed on commission invoices
export const getBilling = async (_req: AuthenticateRequest, res: Response) => {
  const data = await getBillingSettings();
  res.status(200).json({ status: "success", data });
};

// STAFF: The USD→NGN rate a commission invoice would use right now
export const getExchangeRate = async (
  _req: AuthenticateRequest,
  res: Response,
) => {
  const data = await getUsdNgnRate();
  res.status(200).json({ status: "success", data });
};

// ADMIN: Replace the bank accounts. Invoices already issued keep their copy.
export const updateBilling = async (req: AuthenticateRequest, res: Response) => {
  const data = await saveBillingSettings(req.body.bankAccounts, req.user!._id);
  res.status(200).json({
    status: "success",
    message: "Bank details saved",
    data,
  });
};
