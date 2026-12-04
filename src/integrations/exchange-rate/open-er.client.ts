import axios, { AxiosError } from "axios";
import envConfig from "../../configurations/env.configuration.js";

// open.er-api.com (ExchangeRate-API's free, keyless endpoint).
// One USD-based rate set a day; `time_next_update_unix` says when the next one
// lands. Their free terms ask callers not to fetch more often than that, and
// to credit them where the rate is shown.
// Errors come back as HTTP 200 with `result: "error"`.

export const EXCHANGE_RATE_SOURCE = "open.er-api.com";

export type UsdNgnRate = {
  rate: number; // naira per US dollar
  rateDate: Date; // when the provider published this rate
  nextUpdate: Date; // when the provider publishes the next one
};

type LatestResponse = {
  result?: string;
  "error-type"?: string;
  base_code?: string;
  time_last_update_unix?: number;
  time_next_update_unix?: number;
  rates?: Record<string, number>;
};

export const parseUsdNgn = (body: LatestResponse): UsdNgnRate => {
  if (body?.result !== "success")
    throw new Error(`provider error: ${body?.["error-type"] ?? "unknown"}`);
  if (body.base_code !== "USD")
    throw new Error(`unexpected base currency: ${body.base_code}`);

  const rate = body.rates?.NGN;
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0)
    throw new Error(`no usable NGN rate: ${rate}`);

  const published = Number(body.time_last_update_unix);
  const next = Number(body.time_next_update_unix);

  return {
    rate,
    rateDate: new Date(Number.isFinite(published) ? published * 1000 : Date.now()),
    nextUpdate: new Date(
      Number.isFinite(next) ? next * 1000 : Date.now() + 24 * 60 * 60 * 1000,
    ),
  };
};

export const fetchUsdNgnRate = async (): Promise<UsdNgnRate> => {
  try {
    const { data } = await axios.get<LatestResponse>(
      envConfig.EXCHANGE_RATE_URL,
      { timeout: 10_000 },
    );
    return parseUsdNgn(data);
  } catch (err) {
    const detail =
      err instanceof AxiosError
        ? `${err.response?.status ?? err.code} ${JSON.stringify(err.response?.data ?? "")}`
        : err instanceof Error
          ? err.message
          : String(err);
    throw new Error(`[fx] USD→NGN fetch failed: ${detail}`);
  }
};
