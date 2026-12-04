import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import envConfig from "./configurations/env.configuration.js";
import AppError from "./errors/app.error.js";
import globalErrorHandler from "./errors/global.error.js";
import amendmentRouter from "./routers/amendment.router.js";
import authRouter from "./routers/auth.router.js";
import BLRouter from "./routers/bl.router.js";
import bookingRouter from "./routers/booking.router.js";
import chatRouter from "./routers/chat.router.js";
import commodityRouter from "./routers/commodity.router.js";
import freightRouter from "./routers/freight.router.js";
import invoiceRouter from "./routers/invoice.router.js";
import kycRouter from "./routers/kyc.router.js";
import locationRouter from "./routers/location.router.js";
import pipelineRouter from "./routers/pipeline.router.js";
import rateRouter from "./routers/rate.router.js";
import scheduleRouter from "./routers/schedule.router.js";
import settingsRouter from "./routers/settings.router.js";
import ticketRouter from "./routers/ticket.router.js";
import trackingRouter from "./routers/tracking.router.js";
import vesselRouter from "./routers/vessel.router.js";
import webhookRouter from "./routers/webhook.router.js";
const appConfig = async (app) => {
    app
        .use(cors({
        credentials: true,
        origin: [
            "http://localhost:5173",
            "https://freightafford.com",
            // freightafford.com redirects here, so this is where the site runs
            "https://www.freightafford.com",
        ],
    }))
        .use(helmet())
        // A rates import sends a few hundred rates at once; everything else
        // keeps the 100 KB default. Parsed here first, the global parser skips it.
        .use("/api/v1/rates/import", express.json({ limit: "5mb" }))
        .use(express.json())
        .use(cookieParser())
        .set("trust proxy", 1);
    if (envConfig.NODE_ENV === "development") {
        app.use(morgan("dev"));
        const { default: devRouter } = await import("./routers/dev.router.js");
        app.use("/dev", devRouter);
    }
    app.get("/", (req, res) => res.status(200).json({ message: "Freight Afford Server and API is live!" }));
    app.use("/api/v1/auth", authRouter);
    app.use("/api/v1/freight-request", freightRouter);
    app.use("/api/v1/booking", bookingRouter);
    app.use("/api/v1/tracking", trackingRouter);
    app.use("/api/v1/bl", BLRouter);
    app.use("/api/v1/invoice", invoiceRouter);
    app.use("/api/v1/pipeline", pipelineRouter);
    app.use("/api/v1/amendment", amendmentRouter);
    app.use("/api/v1/tickets", ticketRouter);
    app.use("/api/webhook", webhookRouter);
    app.use("/api/v1/chat", chatRouter);
    app.use("/api/v1/locations", locationRouter);
    app.use("/api/v1/commodities", commodityRouter);
    app.use("/api/v1/vessels", vesselRouter);
    app.use("/api/v1/schedules", scheduleRouter);
    app.use("/api/v1/kyc", kycRouter);
    app.use("/api/v1/rates", rateRouter);
    app.use("/api/v1/settings", settingsRouter);
    app.use((req, res, next) => next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404)));
    app.use(globalErrorHandler);
};
export default appConfig;
//# sourceMappingURL=app.config.js.map