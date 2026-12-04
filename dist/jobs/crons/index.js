import cron from "node-cron";
import envConfig from "../../configurations/env.configuration.js";
import { autoCloseStaleTickets } from "../../services/auto-close-ticket.service.js";
import { runMaerskSync } from "../../services/maersk-sync.service.js";
import { sendPendingCommissionInvoices } from "../commission-invoices.js";
import { catchUpMonthlyReport, sendMonthlyReport } from "../monthly-report.js";
import { autoTransitSailedBookings, sendSailingReminders, } from "../sailing-notifications.js";
export const registerCrons = () => {
    // On startup — recover the previous month's report if it was never sent
    // (covers downtime that spanned both the month-end run and the day-1 catch-up).
    (async () => {
        try {
            await catchUpMonthlyReport();
        }
        catch (err) {
            console.error("[cron] Monthly report catch-up failed with error:", err);
        }
    })();
    // Runs daily at midnight (00:00)
    cron.schedule("0 0 * * *", async () => {
        console.log("[cron] Auto-transitioning sailed bookings...");
        await autoTransitSailedBookings();
    });
    // Daily at 01:00, after the sailing-date job and the provider's new
    // exchange rate — commission invoices that didn't go out with the
    // in-transit email.
    cron.schedule("0 1 * * *", async () => {
        console.log("[cron] Sending pending commission invoices...");
        try {
            await sendPendingCommissionInvoices();
        }
        catch (err) {
            console.error("[commission-invoice] Job failed with error:", err);
        }
    });
    // Daily at midnight — 7-day sailing reminders
    cron.schedule("0 0 * * *", async () => {
        console.log("[cron] Sending 7-day sailing reminders...");
        await sendSailingReminders();
    });
    // 11:59 PM on days 28–31 — fires only on the actual last day of the month
    cron.schedule("59 23 28-31 * *", async () => {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        if (tomorrow.getDate() === 1) {
            console.log("[cron] Sending monthly sailed report...");
            await sendMonthlyReport();
        }
    });
    // 00:30 on the 1st of each month — recover the previous month's report if the
    // month-end run above was missed (e.g. server down at 23:59 on the last day).
    cron.schedule("30 0 1 * *", async () => {
        console.log("[cron] Monthly report catch-up check...");
        await catchUpMonthlyReport();
    });
    // Every 6 hours — sync Maersk bookings' dates, vessel and status from
    // Track & Trace. Set MAERSK_TRACKING_SYNC_ENABLED=false to turn it off.
    cron.schedule("0 */6 * * *", async () => {
        if (envConfig.MAERSK_TRACKING_SYNC_ENABLED === "false")
            return;
        console.log("[cron] Syncing bookings with Maersk Track & Trace...");
        try {
            await runMaerskSync();
        }
        catch (err) {
            console.error("[maersk-sync] Job failed with error:", err);
        }
    });
    cron.schedule("0 * * * *", async () => {
        console.log("[AutoClose] Running auto-close job...");
        try {
            await autoCloseStaleTickets();
        }
        catch (err) {
            console.error("[AutoClose] Job failed with error:", err);
        }
    });
    console.log("[cron] Jobs registered.");
};
//# sourceMappingURL=index.js.map