import { z } from "zod";

const text = (label: string, max: number) =>
  z
    .string(`${label} is required`)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} is too long`);

export const bankAccountSchema = z.object({
  bankName: text("Bank name", 80),
  accountName: text("Account name", 120),
  // Digits only, spaces dropped: "1305 717 882" → "1305717882"
  accountNumber: z
    .string("Account number is required")
    .transform((v) => v.replace(/\s+/g, ""))
    .pipe(
      z
        .string()
        .regex(/^\d{6,20}$/, "Account number must be 6 to 20 digits"),
    ),
  currency: z.enum(["NGN", "USD"], "Currency must be NGN or USD"),
});

export const billingSettingsSchema = z.object({
  bankAccounts: z
    .array(bankAccountSchema)
    .min(1, "Add at least one bank account")
    .max(4, "Add at most four bank accounts"),
});

export type BankAccount = z.infer<typeof bankAccountSchema>;
