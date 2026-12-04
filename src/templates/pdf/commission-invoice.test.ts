import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatInvoiceNumber,
  highestSequence,
} from "../../utils/invoice-number.js";
import {
  buildCommissionInvoicePdf,
  money,
  statusLabel,
  type CommissionInvoicePdfData,
} from "./commission-invoice.js";

const account = {
  bankName: "Providus Bank",
  accountName: "EWEBAL INTERNATIONAL NIG LTD",
  accountNumber: "1305717882",
  currency: "NGN",
};

const data: CommissionInvoicePdfData = {
  invoiceNumber: "INV-2026-00042",
  issuedAt: new Date("2026-12-04T10:00:00Z"),
  dueDate: new Date("2026-12-11T10:00:00Z"),
  customerName: "chinedu eze",
  companyName: "agro exports ltd",
  customerEmail: "chinedu@agroexports.ng",
  bookingNumber: "FA-2026-482913",
  carrierBookingNumber: "263829104",
  shippingLine: "Maersk",
  vessel: "MAERSK FRIO",
  sailingDate: new Date("2026-12-03T18:00:00Z"),
  originPort: "apapa, nigeria",
  destinationPort: "rotterdam, netherlands",
  shipmentStatus: "in_transit",
  amountUsd: 250,
  amountNgn: 341543.31,
  exchangeRate: {
    rate: 1366.173231,
    rateDate: new Date("2026-12-04T00:02:32Z"),
    source: "open.er-api.com",
  },
  bankAccounts: [account],
};

const pages = (pdf: Buffer) =>
  (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("commission invoice PDF", () => {
  it("builds a one-page PDF", async () => {
    const pdf = await buildCommissionInvoicePdf(data, { compress: false });
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.equal(pages(pdf), 1);
  });

  it("stays on one page with four accounts and long names", async () => {
    const long = "A".repeat(110);
    const pdf = await buildCommissionInvoicePdf(
      {
        ...data,
        companyName: long,
        customerEmail: `${"x".repeat(60)}@example.com`,
        vessel: long,
        originPort: long,
        bankAccounts: Array.from({ length: 4 }, () => ({
          ...account,
          accountName: long,
        })),
      },
      { compress: false },
    );
    assert.equal(pages(pdf), 1);
  });

  it("still builds without the optional shipment details", async () => {
    const pdf = await buildCommissionInvoicePdf({
      ...data,
      companyName: undefined,
      carrierBookingNumber: undefined,
      shippingLine: undefined,
      vessel: undefined,
      sailingDate: undefined,
      originPort: undefined,
      destinationPort: undefined,
    });
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  });

  it("formats money and status", () => {
    assert.equal(money("NGN", 341543.31), "NGN 341,543.31");
    assert.equal(money("USD", 250), "USD 250.00");
    assert.equal(statusLabel("in_transit"), "In transit");
  });
});

describe("invoice numbers", () => {
  it("pads the sequence and finds the year's highest", () => {
    assert.equal(formatInvoiceNumber(2026, 42), "INV-2026-00042");
    assert.equal(
      highestSequence(
        ["INV-2026-00007", "INV-2026-00012", "INV-2025-00099", "junk"],
        2026,
      ),
      12,
    );
    assert.equal(highestSequence([], 2026), 0);
  });
});
