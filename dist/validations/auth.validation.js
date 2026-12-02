import { z } from "zod";
export const registerSchema = z.object({
    fullname: z.string().min(2).max(120),
    email: z.email(),
    password: z.string().min(8),
    acceptTerms: z.literal(true),
    acceptPrivacyPolicy: z.literal(true).optional(),
    // Older clients sent this instead of acceptPrivacyPolicy.
    acceptedFreightRules: z.literal(true).optional(),
    accountType: z.enum(["export_agent", "exporter"]).optional(),
    phoneNumber: z.string().trim().optional(),
    companyName: z.string().trim().min(2).max(160).optional(),
    // Required by the current sign-up form; optional so older clients still work.
    companyAddress: z.string().trim().min(5).max(300).optional(),
});
export const verifyOtpSchema = z.object({
    email: z.email(),
    otp: z.string().length(6),
});
export const resendOtpSchema = z.object({ email: z.email() });
export const loginSchema = z.object({
    email: z.email(),
    password: z.string().min(8),
});
export const forgotPasswordSchema = z.object({
    email: z.email(),
});
export const resetPasswordSchema = z.object({
    password: z.string().min(8),
});
//# sourceMappingURL=auth.validation.js.map