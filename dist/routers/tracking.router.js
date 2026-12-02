import { Router } from "express";
import { deleteTrackingEvent, getBookingTracking, getBookingTrackingEvents, } from "../controllers/tracking.controller.js";
import { searchShipment } from "../controllers/maersk-tracking.controller.js";
import { authenticate, authorize } from "../middlewares/auth/protection.js";
import { requireVerifiedForTracking } from "../middlewares/kyc.js";
import { trackingRateLimiter } from "../middlewares/rate.limiter.js";
import catchAsync from "../utils/catch-async.js";
const trackingRouter = Router();
trackingRouter.use(authenticate);
// Track & Trace page: look up a shipment by any of its numbers.
// Live tracking is for verified businesses (see middlewares/kyc.ts).
trackingRouter.get("/search", catchAsync(requireVerifiedForTracking), trackingRateLimiter, catchAsync(searchShipment));
trackingRouter.get("/bookings/:bookingId", catchAsync(getBookingTracking));
trackingRouter.get("/bookings/:id", catchAsync(getBookingTrackingEvents));
// trackingRouter.post(
//   "/admin/bookings/:bookingId",
//   authorize("admin"),
//   catchAsync(createTrackingEvent),
// );
trackingRouter.delete("/admin/:id", authorize("admin"), catchAsync(deleteTrackingEvent));
export default trackingRouter;
//# sourceMappingURL=tracking.router.js.map