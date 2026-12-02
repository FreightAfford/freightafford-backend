import BillOfLading from "../models/bl.model.js";
import Booking from "../models/booking.model.js";
import FreightRequest from "../models/freight.model.js";
import Invoice from "../models/invoice.model.js";
import Kyc from "../models/kyc.model.js";
import User from "../models/user.model.js";
export const getAdminOverview = async (req, res, next) => {
    const [totalUsers, totalRequests, pendingRequests, totalBookings, verifiedUsers, pendingVerifications, changesRequested,] = await Promise.all([
        User.countDocuments(),
        FreightRequest.countDocuments(),
        FreightRequest.countDocuments({ status: "pending" }),
        Booking.countDocuments(),
        Kyc.countDocuments({ status: "approved" }),
        // Same as the "Awaiting review" queue on Verifications
        Kyc.countDocuments({ status: { $in: ["submitted", "in_review"] } }),
        // Sent back to the customer; waiting on them, not on us
        Kyc.countDocuments({ status: "changes_requested" }),
    ]);
    res.status(200).json({
        status: "success",
        data: {
            totalUsers,
            totalRequests,
            pendingRequests,
            totalBookings,
            verifiedUsers,
            pendingVerifications,
            changesRequested,
        },
    });
};
const LATEST_SHIPMENT_FIELDS = "bookingNumber status shippingLine vessel vesselImo sailingDate eta carrierBookingNumber containers maerskSync freightRequest createdAt updatedAt";
// The customer's newest booking still on its way, else the newest delivered
// one. Cancelled bookings are never shown.
const findLatestShipment = async (userId) => {
    const latest = (status) => Booking.findOne({ customer: userId, status: { $in: status } })
        .sort("-createdAt")
        .select(LATEST_SHIPMENT_FIELDS)
        .populate("freightRequest", "originPort destinationPort originPortCode destinationPortCode containerSize containerQuantity");
    return ((await latest([
        "awaiting_confirmation",
        "confirmed",
        "in_transit",
        "arrived",
    ])) ?? (await latest(["delivered"])));
};
export const getCustomerOverview = async (req, res, next) => {
    const userId = req.user._id;
    const [totalRequests, totalBookings, bills, invoiceStats, latestShipment] = await Promise.all([
        FreightRequest.countDocuments({ customer: userId }),
        Booking.countDocuments({ customer: userId }),
        BillOfLading.countDocuments({ customer: userId }),
        Invoice.aggregate([
            {
                $match: {
                    customer: userId,
                    status: { $in: ["pending", "awaiting_verification"] },
                },
            },
            {
                $group: {
                    _id: null,
                    totalAmount: { $sum: "$amount" },
                },
            },
        ]),
        findLatestShipment(userId),
    ]);
    res.status(200).json({
        status: "success",
        data: {
            totalRequests,
            totalBookings,
            bills,
            totalInvoiceAmount: invoiceStats[0]?.totalAmount || 0,
            latestShipment,
        },
    });
};
//# sourceMappingURL=pipeline.controller.js.map