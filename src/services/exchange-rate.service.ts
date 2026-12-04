import AppError from "../errors/app.error.js";
import {
  EXCHANGE_RATE_SOURCE,
  fetchUsdNgnRate,
} from "../integrations/exchange-rate/open-er.client.js";
import ExchangeRate from "../models/exchange-rate.model.js";

export type RateQuote = {
  rate: number;
  rateDate: Date;
  source: string;
  // True when the provider couldn't be reached and this is the last rate
  // we saved.
  stale: boolean;
};

const PAIR = "USD_NGN";
const MINUTE = 60 * 1000;
// After a failure, wait before asking the provider again.
const RETRY_AFTER = 15 * MINUTE;

let cached: { quote: RateQuote; until: number } | null = null;

// Keep a fresh rate until the provider publishes the next one (at least
// 10 minutes, at most a day), so we fetch about once a day.
export const cacheUntil = (nextUpdate: Date, now = Date.now()) =>
  Math.min(
    Math.max(nextUpdate.getTime(), now + 10 * MINUTE),
    now + 24 * 60 * MINUTE,
  );

// Naira for a dollar amount, to the kobo.
export const toNaira = (usd: number, rate: number) =>
  Math.round(usd * rate * 100) / 100;

/**
 * Today's USD→NGN rate. Falls back to the last saved rate (stale: true) when
 * the provider is down, and throws a 503 only if no rate was ever saved.
 */
export const getUsdNgnRate = async (): Promise<RateQuote> => {
  if (cached && cached.until > Date.now()) return cached.quote;

  try {
    const fresh = await fetchUsdNgnRate();
    const quote: RateQuote = {
      rate: fresh.rate,
      rateDate: fresh.rateDate,
      source: EXCHANGE_RATE_SOURCE,
      stale: false,
    };
    await ExchangeRate.updateOne(
      { pair: PAIR },
      { ...quote, pair: PAIR, fetchedAt: new Date() },
      { upsert: true },
    ).catch((err) => console.error("[fx] Saving the rate failed:", err));
    cached = { quote, until: cacheUntil(fresh.nextUpdate) };
    return quote;
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);

    const saved = await ExchangeRate.findOne({ pair: PAIR }).lean();
    if (!saved)
      throw new AppError(
        "The exchange rate is unavailable right now. Please try again later.",
        503,
      );

    const quote: RateQuote = {
      rate: saved.rate,
      rateDate: saved.rateDate,
      source: saved.source,
      stale: true,
    };
    cached = { quote, until: Date.now() + RETRY_AFTER };
    return quote;
  }
};

// For tests.
export const clearRateCache = () => {
  cached = null;
};
