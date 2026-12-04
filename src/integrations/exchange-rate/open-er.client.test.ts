import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { cacheUntil, toNaira } from "../../services/exchange-rate.service.js";
import { parseUsdNgn } from "./open-er.client.js";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8"),
  );

describe("open.er-api.com USD→NGN", () => {
  it("reads the naira rate and the publish times", () => {
    const parsed = parseUsdNgn(fixture("latest-usd.json"));
    assert.equal(parsed.rate, 1366.173231);
    assert.equal(parsed.rateDate.toISOString(), "2026-12-04T00:02:32.000Z");
    assert.equal(parsed.nextUpdate.toISOString(), "2026-12-05T00:26:22.000Z");
  });

  it("throws on a provider error, another base or a missing rate", () => {
    assert.throws(
      () => parseUsdNgn(fixture("error-unsupported-code.json")),
      /unsupported-code/,
    );
    const ok = fixture("latest-usd.json");
    assert.throws(() => parseUsdNgn({ ...ok, base_code: "EUR" }), /base/);
    assert.throws(
      () => parseUsdNgn({ ...ok, rates: { ...ok.rates, NGN: 0 } }),
      /NGN/,
    );
    assert.throws(() => parseUsdNgn({ ...ok, rates: {} }), /NGN/);
  });
});

describe("rate helpers", () => {
  it("converts to naira to the kobo", () => {
    assert.equal(toNaira(250, 1366.173231), 341543.31);
    assert.equal(toNaira(0.1, 1500.005), 150);
  });

  it("caches until the next publish, between 10 minutes and a day", () => {
    const now = Date.UTC(2026, 11, 4, 12);
    const in6h = new Date(now + 6 * 3600_000);
    assert.equal(cacheUntil(in6h, now), in6h.getTime());
    assert.equal(cacheUntil(new Date(now - 1000), now), now + 10 * 60_000);
    assert.equal(
      cacheUntil(new Date(now + 3 * 86400_000), now),
      now + 86400_000,
    );
  });
});
