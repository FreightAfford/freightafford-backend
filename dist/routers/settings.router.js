import { Router } from "express";
import { getBilling, getExchangeRate, updateBilling, } from "../controllers/billing-settings.controller.js";
import { authenticate, authorize } from "../middlewares/auth/protection.js";
import { validate } from "../middlewares/validate.js";
import catchAsync from "../utils/catch-async.js";
import { billingSettingsSchema } from "../validations/billing-settings.validation.js";
const settingsRouter = Router();
settingsRouter.use(authenticate);
settingsRouter.get("/billing", authorize("admin", "cso"), catchAsync(getBilling));
settingsRouter.get("/exchange-rate", authorize("admin", "cso"), catchAsync(getExchangeRate));
settingsRouter.put("/billing", authorize("admin"), validate(billingSettingsSchema), catchAsync(updateBilling));
export default settingsRouter;
//# sourceMappingURL=settings.router.js.map