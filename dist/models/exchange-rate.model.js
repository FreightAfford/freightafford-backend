import { Schema, model } from "mongoose";
// The last USD→NGN rate fetched successfully. Used when the provider is down,
// so an invoice can still be issued after a restart.
const exchangeRateSchema = new Schema({
    pair: { type: String, required: true, unique: true }, // "USD_NGN"
    rate: { type: Number, required: true, min: 0 },
    rateDate: { type: Date, required: true },
    source: { type: String, required: true },
    fetchedAt: { type: Date, required: true },
}, { timestamps: true });
const ExchangeRate = model("ExchangeRate", exchangeRateSchema);
export default ExchangeRate;
//# sourceMappingURL=exchange-rate.model.js.map