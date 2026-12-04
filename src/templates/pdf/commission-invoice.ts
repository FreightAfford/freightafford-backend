import { createRequire } from "node:module";
import path from "node:path";
import PDFDocument from "pdfkit";
import { SUPPORT_EMAIL } from "../email/layout.js";
import { SHIP_ICON_PNG } from "./ship-icon.js";

// The commission invoice PDF. Built only from what the invoice stores.
// The fonts have no naira sign in their Latin set, so amounts read "NGN 1,000.00".

export type CommissionInvoicePdfData = {
  invoiceNumber: string;
  issuedAt: Date;
  dueDate: Date;
  customerName: string;
  companyName?: string;
  customerEmail: string;
  bookingNumber: string;
  carrierBookingNumber?: string;
  shippingLine?: string;
  vessel?: string;
  sailingDate?: Date;
  originPort?: string;
  destinationPort?: string;
  shipmentStatus: string;
  amountUsd: number;
  amountNgn: number;
  exchangeRate: { rate: number; rateDate: Date; source: string };
  bankAccounts: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    currency: string;
  }[];
};

const ISSUER = "Freightafford International Logistics";
const TAGLINE = "An arm of EWEBAL International";
const C = {
  ink: "#0f172a",
  muted: "#64748b",
  line: "#e2e8f0",
  soft: "#f8fafc",
  brandSoft: "#eaf4ff",
  brandInk: "#0b5cad",
};
const PAGE = { width: 595.28, margin: 44 };
const CONTENT = PAGE.width - PAGE.margin * 2;

export const money = (currency: "USD" | "NGN", amount: number) =>
  `${currency} ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const day = (d?: Date) =>
  d
    ? new Date(d).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      })
    : "";

// Ports and names are stored lowercase.
const titleCase = (s?: string) =>
  (s ?? "").replace(/\b\w/g, (c) => c.toUpperCase());

// "in_transit" → "In transit"
export const statusLabel = (status: string) =>
  String(status ?? "")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

// The web app's fonts: Plus Jakarta Sans for headings and amounts, Inter for
// everything else. Files come from the @fontsource packages (OFL licence).
const require = createRequire(import.meta.url);
const fontFile = (pkg: string, file: string) =>
  path.join(path.dirname(require.resolve(pkg)), "files", file);
const FONTS = {
  display: fontFile(
    "@fontsource/plus-jakarta-sans",
    "plus-jakarta-sans-latin-700-normal.woff",
  ),
  displayHeavy: fontFile(
    "@fontsource/plus-jakarta-sans",
    "plus-jakarta-sans-latin-800-normal.woff",
  ),
  body: fontFile("@fontsource/inter", "inter-latin-400-normal.woff"),
  medium: fontFile("@fontsource/inter", "inter-latin-500-normal.woff"),
  semibold: fontFile("@fontsource/inter", "inter-latin-600-normal.woff"),
};
type FontName = keyof typeof FONTS;

export const buildCommissionInvoicePdf = (
  data: CommissionInvoicePdfData,
  { compress = true }: { compress?: boolean } = {},
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      // Small bottom margin so the footer line stays on the one page.
      margins: {
        top: PAGE.margin,
        left: PAGE.margin,
        right: PAGE.margin,
        bottom: 16,
      },
      compress,
      info: {
        Title: `Commission invoice ${data.invoiceNumber}`,
        Author: ISSUER,
        Subject: `Booking ${data.bookingNumber}`,
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    for (const [name, file] of Object.entries(FONTS))
      doc.registerFont(name, file);

    const left = PAGE.margin;
    const right = PAGE.width - PAGE.margin;
    const write = (
      font: FontName,
      size: number,
      color: string,
      text: string,
      x: number,
      y: number,
      opts: PDFKit.Mixins.TextOptions = {},
    ) => doc.font(font).fontSize(size).fillColor(color).text(text, x, y, opts);
    const label = (text: string, x: number, y: number, width?: number) =>
      write("body", 9.5, C.muted, text, x, y, { width });
    // Names can be up to 160 characters; cut them at two lines so the
    // invoice always fits one page.
    const twoLines = (size: number) => ({
      height: size * 2.45,
      ellipsis: true,
    });
    const rule = (y: number) =>
      doc
        .moveTo(left, y)
        .lineTo(right, y)
        .lineWidth(0.75)
        .strokeColor(C.line)
        .stroke();

    // ── Header ────────────────────────────────────────────────────────────
    doc.image(SHIP_ICON_PNG, left, 42, { width: 30 });
    write("display", 16, C.ink, ISSUER, left + 40, 42);
    write("medium", 10.5, C.muted, TAGLINE, left + 40, 63);
    write("displayHeavy", 26, C.ink, "INVOICE", left, 36, {
      width: CONTENT,
      align: "right",
      characterSpacing: 1,
    });
    write("medium", 11.5, C.muted, data.invoiceNumber, left, 69, {
      width: CONTENT,
      align: "right",
    });

    // ── Key facts ─────────────────────────────────────────────────────────
    const facts: [string, string][] = [
      ["Invoice date", day(data.issuedAt)],
      ["Sailed", data.sailingDate ? day(data.sailingDate) : "—"],
      ["Booking reference", data.bookingNumber],
    ];
    const factWidth = CONTENT / facts.length;
    facts.forEach(([name, value], i) => {
      const x = left + i * factWidth;
      label(name, x, 112);
      write("display", 13, C.ink, value, x, 127, { width: factWidth - 12 });
    });
    rule(160);

    // ── Billed to / Shipment ──────────────────────────────────────────────
    // Billed to is a plain address block; the shipment column is wider so
    // routes and vessel names rarely wrap.
    const billedWidth = 200;
    const shipX = left + billedWidth + 24;
    const shipWidth = right - shipX;
    const keyWidth = 96;
    write("display", 12, C.ink, "Billed to", left, 178);
    let billedEnd = 200;
    for (const [font, value] of [
      ["semibold", data.companyName ? titleCase(data.companyName) : undefined],
      ["medium", titleCase(data.customerName)],
      ["body", data.customerEmail],
    ] as [FontName, string | undefined][]) {
      if (!value) continue;
      write(font, 11, C.ink, value, left, billedEnd, {
        width: billedWidth,
        ...twoLines(11),
      });
      billedEnd = doc.y + 4;
    }
    const route =
      data.originPort && data.destinationPort
        ? `${titleCase(data.originPort)} to ${titleCase(data.destinationPort)}`
        : undefined;
    write("display", 12, C.ink, "Shipment", shipX, 178);
    let shipEnd = 200;
    for (const [name, value] of [
      ["Carrier booking", data.carrierBookingNumber || "Not provided"],
      ["Shipping line", data.shippingLine],
      ["Vessel", data.vessel],
      ["Route", route],
      ["Status", statusLabel(data.shipmentStatus)],
    ] as [string, string | undefined][]) {
      if (!value) continue;
      label(name, shipX, shipEnd + 1, keyWidth - 6);
      write("medium", 11, C.ink, value, shipX + keyWidth, shipEnd, {
        width: shipWidth - keyWidth,
        ...twoLines(11),
      });
      shipEnd = doc.y + 6;
    }

    // ── Line item ─────────────────────────────────────────────────────────
    let y = Math.max(billedEnd, shipEnd) + 16;
    doc.rect(left, y, CONTENT, 28).fill(C.soft);
    write("semibold", 9.5, C.muted, "DESCRIPTION", left + 12, y + 9, {
      characterSpacing: 0.5,
    });
    write("semibold", 9.5, C.muted, "AMOUNT", left, y + 9, {
      width: CONTENT - 12,
      align: "right",
      characterSpacing: 0.5,
    });
    y += 42;
    write("display", 13, C.ink, "Freight commission", left + 12, y);
    write("display", 13, C.ink, money("USD", data.amountUsd), left, y, {
      width: CONTENT - 12,
      align: "right",
    });
    const sailed = data.sailingDate ? `, sailed ${day(data.sailingDate)}` : "";
    label(
      `Booking ${data.bookingNumber}${sailed}`,
      left + 12,
      y + 20,
      CONTENT * 0.65,
    );
    y = doc.y + 14;
    rule(y);

    // ── Totals ────────────────────────────────────────────────────────────
    const tw = CONTENT * 0.52;
    const tx = right - tw;
    y += 14;
    const totalRow = (name: string, value: string) => {
      write("body", 11, C.muted, name, tx + 14, y);
      write("medium", 11, C.ink, value, tx, y, {
        width: tw - 14,
        align: "right",
      });
      y += 22;
    };
    totalRow("Total (USD)", money("USD", data.amountUsd));
    totalRow(
      "Exchange rate",
      `NGN ${data.exchangeRate.rate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / USD`,
    );
    y += 2;
    doc.roundedRect(tx, y, tw, 46, 8).fill(C.brandSoft);
    write("display", 13, C.ink, "Amount due", tx + 14, y + 15);
    write(
      "displayHeavy",
      18,
      C.brandInk,
      money("NGN", data.amountNgn),
      tx,
      y + 12,
      { width: tw - 14, align: "right" },
    );
    y += 72;

    // ── Payment details ───────────────────────────────────────────────────
    // One row per account: bank, account name, account number.
    write("display", 12, C.ink, "Payment details", left, y);
    y += 24;
    const cols = [
      { name: "Bank", x: left, width: 150 },
      { name: "Account name", x: left + 160, width: 200 },
      { name: "Account number", x: left + 370, width: CONTENT - 370 },
    ];
    for (const col of cols) label(col.name, col.x, y, col.width);
    y += 17;
    rule(y);
    let rowBottom = y;
    for (const account of data.bankAccounts) {
      y = rowBottom + 9;
      const cells: [FontName, number, string][] = [
        ["medium", 11, `${account.bankName} (${account.currency})`],
        ["medium", 11, account.accountName],
        ["display", 13.5, account.accountNumber],
      ];
      cells.forEach(([font, size, value], i) => {
        write(font, size, C.ink, value, cols[i].x, y, {
          width: cols[i].width,
          characterSpacing: font === "display" ? 0.5 : 0,
          ...twoLines(size),
        });
        rowBottom = Math.max(rowBottom, doc.y);
      });
      rowBottom += 8;
      rule(rowBottom);
    }
    y = rowBottom + 14;
    doc
      .font("body")
      .fontSize(11)
      .fillColor(C.ink)
      .text("Please use ", left, y, {
        width: CONTENT,
        continued: true,
      })
      .font("semibold")
      .text(data.invoiceNumber, { continued: true })
      .font("body")
      .text(" as your payment reference.");

    // ── Footer ────────────────────────────────────────────────────────────
    write("body", 9.5, C.muted, `${ISSUER}  ·  ${SUPPORT_EMAIL}`, left, 806, {
      width: CONTENT,
      align: "center",
      lineBreak: false,
    });

    doc.end();
  });
