import fs from "fs/promises";
import path from "path";
import { Resend } from "resend";
import { formatRupiah, formatTanggalWIB } from "@/lib/formatters";

export interface TransactionalEmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  tag?: string;
}

export interface EmailSendResult {
  delivered: boolean;
  provider: "RESEND" | "DEV_OUTBOX";
  messageId?: string;
  previewUrl?: string;
  warning?: string;
}

export function isResendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().startsWith("re_"));
}

function getAppBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

function getFromAddress(): string {
  return process.env.RESEND_FROM_EMAIL?.trim() || "HPPin <onboarding@resend.dev>";
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px 16px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
    <tr>
      <td style="padding:24px 24px 8px 24px;border-bottom:1px solid #f1f5f9;">
        <strong style="font-size:16px;color:#047857;">HPPin Indonesia</strong>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;font-size:14px;line-height:1.6;color:#1e293b;">
        ${bodyHtml}
      </td>
    </tr>
    <tr>
      <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #f1f5f9;font-size:12px;color:#475569;border-radius:0 0 12px 12px;">
        Pesan otomatis dari layanan manajemen HPP dan stok HPPin.
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function writeDevOutbox(
  payload: TransactionalEmailPayload,
  previewUrl?: string
): Promise<EmailSendResult> {
  const storageRoot = path.resolve(process.cwd(), process.env.STORAGE_DIR || "./storage");
  await fs.mkdir(storageRoot, { recursive: true });
  const outboxFile = path.join(storageRoot, "dev-emails.jsonl");
  const entry = {
    sentAt: new Date().toISOString(),
    to: payload.to,
    subject: payload.subject,
    tag: payload.tag ?? "general",
    previewUrl: previewUrl ?? null,
    text: payload.text,
  };
  await fs.appendFile(outboxFile, `${JSON.stringify(entry)}\n`, "utf8");
  return {
    delivered: true,
    provider: "DEV_OUTBOX",
    previewUrl,
  };
}

export async function sendTransactionalEmail(
  payload: TransactionalEmailPayload,
  actionLinkForDev?: string
): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return writeDevOutbox(payload, actionLinkForDev);
  }

  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send({
    from: getFromAddress(),
    to: [payload.to],
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
  });

  // Fall back to local outbox when Resend is still in sandbox mode (onboarding@resend.dev)
  // so tenant onboarding and staff invitations never fail after committing to the database.
  if (error) {
    const fallback = await writeDevOutbox(payload, actionLinkForDev);
    return {
      ...fallback,
      delivered: false,
      warning: error.message,
    };
  }

  return {
    delivered: true,
    provider: "RESEND",
    messageId: data?.id,
  };
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  tenantName: string;
  rawToken: string;
}): Promise<EmailSendResult> {
  const verifyUrl = `${getAppBaseUrl()}/verifikasi-email?token=${encodeURIComponent(params.rawToken)}`;
  const subject = `Verifikasi email usaha ${params.tenantName} di HPPin`;
  const html = wrapEmailLayout(
    subject,
    `<p style="margin-top:0;">Halo <strong>${escapeHtml(params.fullName)}</strong>,</p>
     <p>Akun usaha <strong>${escapeHtml(params.tenantName)}</strong> telah dibuat di HPPin. Konfirmasi alamat email Anda melalui tombol di bawah ini:</p>
     <p style="margin:24px 0;">
       <a href="${verifyUrl}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;">Verifikasi Email Usaha</a>
     </p>
     <p style="font-size:12px;color:#475569;">Tautan berlaku selama 24 jam. Jika tombol tidak berfungsi, salin alamat ini ke browser:<br/>${escapeHtml(verifyUrl)}</p>`
  );
  const text = `Halo ${params.fullName},\n\nKonfirmasi email usaha ${params.tenantName} di HPPin melalui tautan berikut (berlaku 24 jam):\n${verifyUrl}`;

  return sendTransactionalEmail(
    { to: params.to, subject, html, text, tag: "email_verify" },
    verifyUrl
  );
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  rawToken: string;
}): Promise<EmailSendResult> {
  const resetUrl = `${getAppBaseUrl()}/reset-sandi?token=${encodeURIComponent(params.rawToken)}`;
  const subject = "Permintaan atur ulang kata sandi HPPin";
  const html = wrapEmailLayout(
    subject,
    `<p style="margin-top:0;">Halo <strong>${escapeHtml(params.fullName)}</strong>,</p>
     <p>Kami menerima permintaan untuk mengatur ulang kata sandi akun HPPin Anda. Buka tautan berikut untuk membuat kata sandi baru:</p>
     <p style="margin:24px 0;">
       <a href="${resetUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;">Buat Kata Sandi Baru</a>
     </p>
     <p style="font-size:12px;color:#475569;">Tautan berlaku selama 1 jam. Abaikan pesan ini jika Anda tidak merasa meminta pengaturan ulang sandi.</p>`
  );
  const text = `Halo ${params.fullName},\n\nAtur ulang kata sandi HPPin Anda melalui tautan berikut (berlaku 1 jam):\n${resetUrl}`;

  return sendTransactionalEmail(
    { to: params.to, subject, html, text, tag: "password_reset" },
    resetUrl
  );
}

export async function sendStaffInvitationEmail(params: {
  to: string;
  staffName: string;
  tenantName: string;
  inviterName: string;
  role: "OWNER" | "STAFF";
  rawToken: string;
}): Promise<EmailSendResult> {
  const acceptUrl = `${getAppBaseUrl()}/terima-undangan?token=${encodeURIComponent(params.rawToken)}`;
  const roleLabel = params.role === "OWNER" ? "Pemilik (Owner)" : "Staf Operasional";
  const subject = `Undangan bergabung ke ${params.tenantName} di HPPin`;
  const html = wrapEmailLayout(
    subject,
    `<p style="margin-top:0;">Halo <strong>${escapeHtml(params.staffName)}</strong>,</p>
     <p><strong>${escapeHtml(params.inviterName)}</strong> mengundang Anda bergabung ke usaha <strong>${escapeHtml(params.tenantName)}</strong> sebagai <strong>${roleLabel}</strong>.</p>
     <p style="margin:24px 0;">
       <a href="${acceptUrl}" style="display:inline-block;background:#047857;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 18px;border-radius:8px;">Terima Undangan & Buat Sandi</a>
     </p>
     <p style="font-size:12px;color:#475569;">Undangan ini berlaku selama 7 hari.<br/>${escapeHtml(acceptUrl)}</p>`
  );
  const text = `Halo ${params.staffName},\n\n${params.inviterName} mengundang Anda bergabung ke ${params.tenantName} (${roleLabel}). Terima undangan di:\n${acceptUrl}`;

  return sendTransactionalEmail(
    { to: params.to, subject, html, text, tag: "staff_invite" },
    acceptUrl
  );
}

export async function sendInvoicePaidEmail(params: {
  to: string;
  tenantName: string;
  invoiceNumber: string;
  planName: string;
  amountRp: number;
  periodEnd: Date;
}): Promise<EmailSendResult> {
  const settingsUrl = `${getAppBaseUrl()}/pengaturan`;
  const subject = `Pembayaran diterima: ${params.invoiceNumber} (${params.planName})`;
  const html = wrapEmailLayout(
    subject,
    `<p style="margin-top:0;">Pembayaran paket untuk <strong>${escapeHtml(params.tenantName)}</strong> telah aktif.</p>
     <ul style="padding-left:18px;">
       <li>Nomor Tagihan: <strong>${escapeHtml(params.invoiceNumber)}</strong></li>
       <li>Paket Aktif: <strong>${escapeHtml(params.planName)}</strong></li>
       <li>Nominal: <strong>${formatRupiah(params.amountRp)}</strong></li>
       <li>Berlaku hingga: <strong>${formatTanggalWIB(params.periodEnd)}</strong></li>
     </ul>
     <p><a href="${settingsUrl}" style="color:#047857;font-weight:600;">Lihat detail langganan di Pengaturan Usaha</a></p>`
  );
  const text = `Pembayaran ${params.invoiceNumber} untuk ${params.tenantName} (${params.planName}, ${formatRupiah(params.amountRp)}) telah aktif hingga ${formatTanggalWIB(params.periodEnd)}.`;

  return sendTransactionalEmail(
    { to: params.to, subject, html, text, tag: "invoice_paid" },
    settingsUrl
  );
}

export async function sendMarginAlertDigestEmail(params: {
  to: string;
  tenantName: string;
  alerts: Array<{
    menuName: string;
    previousHpp: number;
    newHpp: number;
    currentMarginPct: number;
    targetMarginPct: number;
  }>;
}): Promise<EmailSendResult | null> {
  if (params.alerts.length === 0) return null;
  const menuUrl = `${getAppBaseUrl()}/menu`;
  const subject = `Peringatan margin menu ${params.tenantName}: ${params.alerts.length} menu di bawah target`;
  const rowsHtml = params.alerts
    .map(
      (a) =>
        `<li><strong>${escapeHtml(a.menuName)}</strong>: HPP naik dari ${formatRupiah(a.previousHpp)} ke ${formatRupiah(a.newHpp)}, margin kini <strong>${a.currentMarginPct}%</strong> (target ${a.targetMarginPct}%).</li>`
    )
    .join("");
  const html = wrapEmailLayout(
    subject,
    `<p style="margin-top:0;">Nota belanja terbaru mengubah HPP bahan baku pada <strong>${escapeHtml(params.tenantName)}</strong> dan menurunkan margin menu berikut di bawah target:</p>
     <ul style="padding-left:18px;">${rowsHtml}</ul>
     <p style="margin-top:20px;">
       <a href="${menuUrl}" style="display:inline-block;background:#be123c;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 16px;border-radius:8px;">Tinjau Harga Jual Menu</a>
     </p>`
  );
  const text = params.alerts
    .map(
      (a) =>
        `- ${a.menuName}: HPP ${formatRupiah(a.previousHpp)} -> ${formatRupiah(a.newHpp)}, margin ${a.currentMarginPct}% (target ${a.targetMarginPct}%)`
    )
    .join("\n");

  return sendTransactionalEmail(
    { to: params.to, subject, html, text, tag: "margin_alert" },
    menuUrl
  );
}
