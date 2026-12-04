import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billingSettingsSchema } from "./billing-settings.validation.js";

const providus = {
  bankName: " Providus Bank ",
  accountName: "EWEBAL INTERNATIONAL NIG LTD",
  accountNumber: "1305 717 882",
  currency: "NGN",
};

describe("billing settings input", () => {
  it("trims text and drops spaces from the account number", () => {
    const parsed = billingSettingsSchema.parse({ bankAccounts: [providus] });
    assert.equal(parsed.bankAccounts[0].bankName, "Providus Bank");
    assert.equal(parsed.bankAccounts[0].accountNumber, "1305717882");
  });

  it("needs one to four accounts", () => {
    assert.equal(billingSettingsSchema.safeParse({ bankAccounts: [] }).success, false);
    const five = Array.from({ length: 5 }, () => providus);
    assert.equal(billingSettingsSchema.safeParse({ bankAccounts: five }).success, false);
  });

  it("rejects bad account numbers, blank names and unknown currencies", () => {
    for (const bad of [
      { ...providus, accountNumber: "13057-17882" },
      { ...providus, accountNumber: "123" },
      { ...providus, accountName: "   " },
      { ...providus, currency: "EUR" },
    ])
      assert.equal(
        billingSettingsSchema.safeParse({ bankAccounts: [bad] }).success,
        false,
        JSON.stringify(bad),
      );
  });
});
