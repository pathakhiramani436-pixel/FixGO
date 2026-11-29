import nodemailer from 'nodemailer';

export const DEFAULT_PLATFORM_EMAIL = 'pathakhiramani436@gmail.com';

export type EmailTransportKind = 'gmail_smtp' | 'ethereal_smtp' | 'gmail_api' | 'failed';

export interface EmailDeliveryRecord {
  id: string;
  recipientEmail: string;
  senderEmail: string;
  subject: string;
  transport: EmailTransportKind;
  previewUrl: string | null;
  messageId: string | null;
  sentAt: string;
}

const recentDeliveries: EmailDeliveryRecord[] = [];
const MAX_OUTBOX_RECORDS = 40;

export function recordEmailDelivery(entry: Omit<EmailDeliveryRecord, 'id' | 'sentAt'>): EmailDeliveryRecord {
  const record: EmailDeliveryRecord = {
    ...entry,
    id: `mail_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    sentAt: new Date().toISOString(),
  };
  recentDeliveries.unshift(record);
  if (recentDeliveries.length > MAX_OUTBOX_RECORDS) {
    recentDeliveries.length = MAX_OUTBOX_RECORDS;
  }
  return record;
}

export function getRecentEmailDeliveries(recipientEmail?: string): EmailDeliveryRecord[] {
  if (!recipientEmail) return [...recentDeliveries];
  const target = recipientEmail.trim().toLowerCase();
  return recentDeliveries.filter(
    (r) => r.recipientEmail.toLowerCase() === target || r.senderEmail.toLowerCase() === target
  );
}

export function getPlatformEmailConfig() {
  const ownerEmail = (process.env.ADMIN_OWNER_EMAIL || DEFAULT_PLATFORM_EMAIL).trim().toLowerCase();
  const smtpUser = (process.env.SMTP_USER || DEFAULT_PLATFORM_EMAIL).trim();
  const smtpPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();
  const smtpHost = (process.env.SMTP_HOST || (smtpPass ? 'smtp.gmail.com' : '')).trim();
  const smtpPort = Number(process.env.SMTP_PORT || 465);
  const mailFrom = (process.env.MAIL_FROM || `FixGo <${smtpUser}>`).trim();
  const gmailSmtpConfigured = Boolean(smtpHost && smtpUser && smtpPass);

  return {
    ownerEmail,
    smtpUser,
    smtpPass,
    smtpHost,
    smtpPort,
    mailFrom,
    smtpConfigured: gmailSmtpConfigured,
    liveDeliveryReady: true,
    activeTransport: (gmailSmtpConfigured ? 'gmail_smtp' : 'ethereal_smtp') as EmailTransportKind,
  };
}

let cachedEtherealAccount: { user: string; pass: string } | null = null;
let pendingEtherealPromise: Promise<{ user: string; pass: string }> | null = null;

async function getEtherealAccount(): Promise<{ user: string; pass: string }> {
  if (cachedEtherealAccount) return cachedEtherealAccount;
  if (!pendingEtherealPromise) {
    pendingEtherealPromise = nodemailer
      .createTestAccount()
      .then((acc) => {
        cachedEtherealAccount = { user: acc.user, pass: acc.pass };
        return cachedEtherealAccount;
      })
      .catch((err) => {
        pendingEtherealPromise = null;
        throw err;
      });
  }
  return pendingEtherealPromise;
}

export interface MailSendResult {
  deliveredViaSmtp: boolean;
  transport: EmailTransportKind;
  senderEmail: string;
  recipientEmail: string;
  previewUrl?: string;
  messageId?: string;
  error?: string;
}

async function sendMail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<MailSendResult> {
  const cfg = getPlatformEmailConfig();

  // 1. Direct Gmail SMTP when SMTP_PASS / GMAIL_APP_PASSWORD is present
  if (cfg.smtpConfigured) {
    try {
      const transporter = nodemailer.createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpPort === 465,
        auth: {
          user: cfg.smtpUser,
          pass: cfg.smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from: cfg.mailFrom,
        to: input.to,
        replyTo: cfg.smtpUser,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });

      recordEmailDelivery({
        recipientEmail: input.to,
        senderEmail: cfg.smtpUser,
        subject: input.subject,
        transport: 'gmail_smtp',
        previewUrl: null,
        messageId: info.messageId || null,
      });

      return {
        deliveredViaSmtp: true,
        transport: 'gmail_smtp',
        senderEmail: cfg.smtpUser,
        recipientEmail: input.to,
        messageId: info.messageId,
      };
    } catch (err) {
      console.error('Gmail SMTP delivery failed, falling back to Ethereal SMTP:', err);
    }
  }

  // 2. Live Ethereal SMTP Relay (real SMTP over port 587 with inspectable preview URL)
  try {
    const ethereal = await getEtherealAccount();
    const transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: ethereal.user,
        pass: ethereal.pass,
      },
    });

    const info = await transporter.sendMail({
      from: `FixGo <${cfg.smtpUser}>`,
      sender: ethereal.user,
      replyTo: cfg.smtpUser,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });

    const previewUrl = nodemailer.getTestMessageUrl(info) || undefined;

    recordEmailDelivery({
      recipientEmail: input.to,
      senderEmail: cfg.smtpUser,
      subject: input.subject,
      transport: 'ethereal_smtp',
      previewUrl: previewUrl || null,
      messageId: info.messageId || null,
    });

    return {
      deliveredViaSmtp: true,
      transport: 'ethereal_smtp',
      senderEmail: cfg.smtpUser,
      recipientEmail: input.to,
      previewUrl,
      messageId: info.messageId,
    };
  } catch (err) {
    console.error('Ethereal SMTP delivery failed:', err);
    return {
      deliveredViaSmtp: false,
      transport: 'failed',
      senderEmail: cfg.smtpUser,
      recipientEmail: input.to,
      error: err instanceof Error ? err.message : 'SMTP delivery failed',
    };
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  code: string;
}): Promise<MailSendResult> {
  return sendMail({
    to: params.to,
    subject: `FixGo Email Verification Code: ${params.code}`,
    text: `Hi ${params.fullName},\n\nYour FixGo email verification code is: ${params.code}\n\nThank you,\nFixGo Support (${DEFAULT_PLATFORM_EMAIL})`,
    html: `<div style="font-family:sans-serif;max-width:480px;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#0f172a;">Verify your FixGo email</h2>
      <p style="color:#475569;font-size:14px;">Hi ${params.fullName}, enter the code below to verify your FixGo account:</p>
      <p style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;color:#059669;background:#ecfdf5;padding:12px;border-radius:8px;text-align:center;">${params.code}</p>
      <p style="color:#64748b;font-size:12px;">Sent via FixGo (${DEFAULT_PLATFORM_EMAIL})</p>
    </div>`,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  code: string;
}): Promise<MailSendResult> {
  return sendMail({
    to: params.to,
    subject: `FixGo Password Reset Code: ${params.code}`,
    text: `Hi ${params.fullName},\n\nUse this 30-minute reset code to update your FixGo password: ${params.code}\n\nIf you did not request this, you can safely ignore this email.\nFixGo Support (${DEFAULT_PLATFORM_EMAIL})`,
    html: `<div style="font-family:sans-serif;max-width:480px;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#0f172a;">Reset your FixGo password</h2>
      <p style="color:#475569;font-size:14px;">Hi ${params.fullName}, use the code below within 30 minutes to choose a new password:</p>
      <p style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;color:#0284c7;background:#f0f9ff;padding:12px;border-radius:8px;text-align:center;">${params.code}</p>
      <p style="color:#64748b;font-size:12px;">Sent via FixGo (${DEFAULT_PLATFORM_EMAIL})</p>
    </div>`,
  });
}

export async function sendPaymentReceiptEmail(params: {
  to: string;
  fullName: string;
  amountInr: number;
  purpose: string;
  referenceId: string;
  modeLabel: string;
}): Promise<MailSendResult> {
  return sendMail({
    to: params.to,
    subject: `FixGo Sandbox Receipt (${params.referenceId}) - ₹${params.amountInr}`,
    text: `Hi ${params.fullName},\n\nYour ${params.modeLabel} payment of ₹${params.amountInr} for ${params.purpose} succeeded.\nReceipt ID: ${params.referenceId}\n\nNote: This transaction was processed in Sandbox Test Mode with no real money charged.\nFixGo Support (${DEFAULT_PLATFORM_EMAIL})`,
    html: `<div style="font-family:sans-serif;max-width:480px;padding:16px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#0f172a;">FixGo Payment Receipt</h2>
      <p style="color:#475569;font-size:14px;">Hi ${params.fullName},</p>
      <p style="color:#334155;font-size:14px;">Payment for <strong>${params.purpose}</strong> completed in <strong>${params.modeLabel}</strong>.</p>
      <p style="font-family:monospace;font-size:18px;font-weight:700;color:#059669;">₹${params.amountInr} INR · Ref: ${params.referenceId}</p>
      <p style="color:#64748b;font-size:12px;">Sandbox Test Mode — No real money was charged. Contact: ${DEFAULT_PLATFORM_EMAIL}</p>
    </div>`,
  });
}

export async function sendCustomTestEmail(params: {
  to: string;
  subject: string;
  message: string;
  fullName: string;
}): Promise<MailSendResult> {
  return sendMail({
    to: params.to,
    subject: params.subject,
    text: `${params.message}\n\nSent by ${params.fullName} via FixGo (${DEFAULT_PLATFORM_EMAIL})`,
    html: `<div style="font-family:sans-serif;max-width:520px;padding:18px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="margin:0 0 10px;color:#0f172a;">${params.subject}</h2>
      <p style="color:#334155;font-size:14px;white-space:pre-line;">${params.message}</p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:14px 0;" />
      <p style="color:#64748b;font-size:12px;">Sent by ${params.fullName} via FixGo (${DEFAULT_PLATFORM_EMAIL})</p>
    </div>`,
  });
}
