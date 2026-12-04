import { Counter } from "../models/counter.model.js";
import Invoice from "../models/invoice.model.js";

// INV-2026-00042: the year, then a per-year sequence.
export const formatInvoiceNumber = (year: number, n: number) =>
  `INV-${year}-${String(n).padStart(5, "0")}`;

// Highest sequence number in a list of invoice numbers for one year.
export const highestSequence = (numbers: string[], year: number) =>
  numbers.reduce((max, num) => {
    const match = new RegExp(`^INV-${year}-(\\d+)$`).exec(num);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);

/**
 * Next invoice number, safe when two invoices are made at once (an atomic
 * counter, where counting documents could hand out the same number twice).
 * The first time a year's counter is used it starts from the highest number
 * already issued that year, so it never repeats an older invoice's number.
 */
export const nextInvoiceNumber = async (now = new Date()) => {
  const year = now.getFullYear();
  const name = `invoice-${year}`;

  if (!(await Counter.exists({ name }))) {
    const existing = await Invoice.find(
      { invoiceNumber: { $regex: `^INV-${year}-` } },
      { invoiceNumber: 1 },
    ).lean();
    const start = highestSequence(
      existing.map((i) => i.invoiceNumber),
      year,
    );
    // Insert only if still missing; a concurrent caller may have made it.
    await Counter.updateOne(
      { name },
      { $setOnInsert: { value: start } },
      { upsert: true },
    ).catch((err) => {
      if (err?.code !== 11000) throw err; // duplicate: the other caller won
    });
  }

  const counter = await Counter.findOneAndUpdate(
    { name },
    { $inc: { value: 1 } },
    { returnDocument: "after" },
  );
  return formatInvoiceNumber(year, counter!.value);
};
