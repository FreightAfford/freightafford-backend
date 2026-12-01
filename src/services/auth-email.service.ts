import envConfig from "../configurations/env.configuration.js";
import User from "../models/user.model.js";
import {
  FROM,
  button,
  details,
  emailLayout,
  escapeHtml,
  firstName,
  firstNameText,
  gap,
  linkFallback,
  otpCode,
  paragraph,
  smallPrint,
  titleCase,
} from "../templates/email/layout.js";
import { formatPhoneNumber } from "../utils/phone-format.js";
import { resend } from "./email.service.js";

const otpEmail = (fullname: string, otp: string, expiry: number, isResend: boolean) =>
  emailLayout({
    preheader: `It expires in ${expiry} minutes.`,
    status: ["Verification", "blue"],
    heading: isResend
      ? "Your new code"
      : firstNameText(fullname)
        ? `Verify your email, ${firstNameText(fullname)}`
        : "Verify your email",
    body:
      paragraph(`Enter this code to verify your email. It expires in ${expiry} minutes.`) +
      otpCode(otp) +
      smallPrint("If you didn't request this, you can ignore this email."),
  });

export const sendOTPEmail = async (
  email: string,
  fullname: string,
  otp: string,
  expiry: number,
) => {
  return resend.emails.send({
    from: FROM(),
    to: email,
    subject: `${otp} is your Freightafford code`,
    html: otpEmail(fullname, otp, expiry, false),
  });
};

export const resendOTPEmail = async (
  email: string,
  fullname: string,
  otp: string,
  expiry: number,
) => {
  return resend.emails.send({
    from: FROM(),
    to: email,
    subject: `${otp} is your Freightafford code`,
    html: otpEmail(fullname, otp, expiry, true),
  });
};

export const passwordResetEmail = async (
  email: string,
  fullname: string,
  resetLink: string,
  expiry: number,
) => {
  const name = firstName(fullname);
  return resend.emails.send({
    from: FROM(),
    to: email,
    subject: "Reset your Freightafford password",
    html: emailLayout({
      preheader: `This link expires in ${expiry} minutes.`,
      status: ["Password reset", "blue"],
      heading: "Reset your password",
      body:
        paragraph(
          `${name ? `Hi ${name}, use` : "Use"} the button below to choose a new password. The link expires in ${expiry} minutes.`,
        ) +
        button("Choose a new password", resetLink) +
        linkFallback(resetLink) +
        gap(18) +
        smallPrint("If you didn't ask for this, ignore this email. Your password won't change."),
    }),
  });
};

/** To every active admin, once a new customer has verified their email. */
export const sendNewCustomerEmail = async (customer: {
  id: string;
  fullname: string;
  email: string;
  accountType?: string;
  companyName?: string;
  companyAddress?: string;
  phoneNumber?: string;
}) => {
  const admins = await User.find({ role: "admin", status: "active" }, { email: 1 }).lean();
  const recipients = admins.map((admin) => admin.email).filter(Boolean);
  if (recipients.length === 0) {
    console.warn("[auth-email] no admin users to notify of a new customer");
    return { error: null };
  }

  const name = titleCase(customer.fullname);
  const company = customer.companyName ? titleCase(customer.companyName) : "";
  const accountType = customer.accountType === "exporter" ? "Exporter" : "Export agent";
  const app = envConfig.CLIENT_URL ?? "https://freightafford.com";

  return resend.emails.send({
    from: FROM(),
    // The rest are bcc'd, so the team's addresses aren't all shown.
    to: recipients[0]!,
    ...(recipients.length > 1 && { bcc: recipients.slice(1) }),
    subject: `New customer: ${company || name}`,
    html: emailLayout({
      preheader: `${name} · ${accountType}`,
      status: ["New customer", "blue"],
      heading: "A new customer has signed up",
      body:
        details([
          ["Name", escapeHtml(name)],
          ["Email", escapeHtml(customer.email)],
          customer.phoneNumber && ["Phone", escapeHtml(formatPhoneNumber(customer.phoneNumber))],
          ["Account type", accountType],
          company && ["Company", escapeHtml(company)],
          customer.companyAddress && ["Address", escapeHtml(titleCase(customer.companyAddress))],
        ]) +
        button("View customer", `${app}/app/admin/users/${encodeURIComponent(customer.id)}`),
    }),
  });
};
