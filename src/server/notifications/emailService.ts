import "server-only";

import nodemailer, { type Transporter } from "nodemailer";
import { createEmailDeliveries } from "@/database";
import { resolveAppBaseUrl } from "@/lib/rbac";

export interface EmailDispatchSummary {
  recipientCount: number;
  sentCount: number;
  loggedCount: number;
  failedCount: number;
}

export interface EmailDispatchMessage {
  recipientUserId?: string | null;
  recipientEmail: string;
  recipientName?: string | null;
  subject: string;
  text: string;
  html: string;
  templateType: string;
  clubId?: string | null;
  eventId?: string | null;
}

export interface RenderedEmailContent {
  subject: string;
  text: string;
  html: string;
}

let cachedTransporter: Transporter | null = null;
let cachedTransportSignature: string | null = null;

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim());
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || "";
  const port = Number(process.env.SMTP_PORT || "587") || 587;
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS || "";
  const from =
    process.env.SMTP_FROM?.trim() || "Fomous HCMUS <no-reply@fomous.local>";
  return { host, port, secure, user, pass, from };
}

function getTransporter(): { transporter: Transporter; from: string } | null {
  const config = getSmtpConfig();
  if (!config.host) return null;

  const signature = `${config.host}|${config.port}|${config.secure}|${config.user}|${config.pass}|${config.from}`;
  if (!cachedTransporter || cachedTransportSignature !== signature) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });
    cachedTransportSignature = signature;
  }

  return { transporter: cachedTransporter, from: config.from };
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatVietnamTimestamp(date: Date | string | null): string {
  if (date === null) return "TBA";
  const parsed = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(parsed.getTime())) return "TBA";
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(parsed) + " (GMT+7)"
  );
}

function resolveActionUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, resolveAppBaseUrl()).toString();
}

function wrapBrandedEmail(params: {
  eyebrow: string;
  heading: string;
  intro: string;
  contentHtml?: string;
  contentText?: string;
  details?: Array<{ label: string; value: string }>;
  highlightBox?: { label: string; body: string; tone?: "info" | "warning" | "danger" };
  ctaLabel?: string;
  ctaPath?: string;
  footerNote?: string;
}): { html: string; text: string } {
  const ctaUrl = params.ctaPath ? resolveActionUrl(params.ctaPath) : null;
  const tonePalette =
    params.highlightBox?.tone === "danger"
      ? { bg: "#fdecea", border: "#f2b8b5", text: "#911c13" }
      : params.highlightBox?.tone === "warning"
        ? { bg: "#fffbeb", border: "#fcd34d", text: "#92400e" }
        : { bg: "#eef3fa", border: "#c2d4ec", text: "#003f88" };

  const detailsHtml =
    params.details && params.details.length > 0
      ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:16px 0;background:#f8fafc;border:1px solid #d8dce2;border-radius:8px;">
          ${params.details
            .map(
              (item) => `<tr>
                <td style="padding:10px 14px;border-bottom:1px solid #e6e8ec;font-size:12px;font-weight:700;color:#505965;width:150px;vertical-align:top;">${escapeHtml(item.label)}</td>
                <td style="padding:10px 14px;border-bottom:1px solid #e6e8ec;font-size:14px;color:#1f2328;">${escapeHtml(item.value)}</td>
              </tr>`,
            )
            .join("")}
        </table>`
      : "";

  const highlightHtml = params.highlightBox
    ? `<div style="margin:16px 0;padding:14px 16px;border-radius:8px;background:${tonePalette.bg};border:1px solid ${tonePalette.border};color:${tonePalette.text};">
        <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">${escapeHtml(params.highlightBox.label)}</div>
        <div style="font-size:14px;line-height:1.5;white-space:pre-line;">${escapeHtml(params.highlightBox.body)}</div>
      </div>`
    : "";

  const ctaHtml =
    ctaUrl && params.ctaLabel
      ? `<div style="margin-top:22px;">
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#003f88;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">${escapeHtml(params.ctaLabel)}</a>
        </div>`
      : "";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#fafafa;font-family:'Be Vietnam Pro',Arial,Helvetica,sans-serif;color:#1f2328;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #d8dce2;border-radius:12px;overflow:hidden;">
      <div style="padding:18px 24px;background:#003f88;color:#ffffff;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;opacity:0.85;">${escapeHtml(params.eyebrow)}</div>
        <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;font-weight:700;color:#ffffff;">${escapeHtml(params.heading)}</h1>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:#1f2328;white-space:pre-line;">${escapeHtml(params.intro)}</p>
        ${params.contentHtml ?? ""}
        ${detailsHtml}
        ${highlightHtml}
        ${ctaHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e6e8ec;font-size:12px;color:#505965;">
        ${escapeHtml(params.footerNote ?? "Fomous Campus Event Hub · VNU-HCM University of Science (HCMUS)")}
      </div>
    </div>
  </body>
</html>`;

  const lines: string[] = [
    `[${params.eyebrow}] ${params.heading}`,
    "",
    params.intro,
  ];
  if (params.contentText) {
    lines.push("", params.contentText);
  }
  if (params.details && params.details.length > 0) {
    lines.push("");
    for (const item of params.details) {
      lines.push(`${item.label}: ${item.value}`);
    }
  }
  if (params.highlightBox) {
    lines.push("", `${params.highlightBox.label}:`, params.highlightBox.body);
  }
  if (ctaUrl && params.ctaLabel) {
    lines.push("", `${params.ctaLabel}: ${ctaUrl}`);
  }
  lines.push(
    "",
    params.footerNote ??
      "Fomous Campus Event Hub · VNU-HCM University of Science (HCMUS)",
  );

  return { html, text: lines.join("\n") };
}

export function buildAdminEventModerationEmail(params: {
  action: "removed" | "cancelled";
  eventTitle: string;
  clubName: string;
  actorName: string;
  reason: string;
  moderatedAt?: Date;
}): RenderedEmailContent {
  const actionLabel = params.action === "removed" ? "removed" : "cancelled";
  const subject = `[Fomous Moderation] Event ${actionLabel}: ${params.eventTitle}`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "Platform Moderation Notice (UC16)",
    heading: `Event ${actionLabel} by Administrator`,
    intro: `An administrator has ${actionLabel} an event announcement belonging to ${params.clubName}. Students can no longer register for or view this event in the active campus feed.`,
    details: [
      { label: "Event", value: params.eventTitle },
      { label: "Organizing Club", value: params.clubName },
      { label: "Moderated By", value: params.actorName },
      {
        label: "Timestamp",
        value: formatVietnamTimestamp(params.moderatedAt ?? new Date()),
      },
    ],
    highlightBox: {
      label: "Administrator Reason",
      body: params.reason,
      tone: "danger",
    },
    ctaLabel: "Open Organizer Hub",
    ctaPath: "/organizer",
  });
  return { subject, html, text };
}

export function buildClubStatusEmail(params: {
  action: "approved" | "rejected" | "suspended" | "reactivated";
  clubName: string;
  clubId: string;
  actorName: string;
  reason?: string | null;
}): RenderedEmailContent {
  const titleMap = {
    approved: `Club approved: ${params.clubName}`,
    rejected: `Club proposal not approved: ${params.clubName}`,
    suspended: `Club suspended: ${params.clubName}`,
    reactivated: `Club reactivated: ${params.clubName}`,
  } as const;

  const introMap = {
    approved: `${params.clubName} has been verified by ${params.actorName}. Your club now appears in the public HCMUS Club Directory and can publish campus events.`,
    rejected: `Your proposal for ${params.clubName} was reviewed by ${params.actorName} and was not approved at this time.`,
    suspended: `${params.clubName} has been suspended by ${params.actorName}. While suspended, your club is hidden from the directory, its events are hidden from student feeds, and event publishing/notifications are paused.`,
    reactivated: `${params.clubName} has been reactivated by ${params.actorName}. Your club profile and published events are visible to students again.`,
  } as const;

  const subject = `[Fomous Clubs] ${titleMap[params.action]}`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "Club Governance",
    heading: titleMap[params.action],
    intro: introMap[params.action],
    details: [
      { label: "Club", value: params.clubName },
      { label: "Reviewed By", value: params.actorName },
      { label: "Timestamp", value: formatVietnamTimestamp(new Date()) },
    ],
    highlightBox: params.reason
      ? {
          label:
            params.action === "suspended"
              ? "Suspension Reason"
              : "Reviewer Note",
          body: params.reason,
          tone:
            params.action === "approved" || params.action === "reactivated"
              ? "info"
              : "danger",
        }
      : undefined,
    ctaLabel:
      params.action === "rejected" ? "View My Clubs" : "Open Club Workspace",
    ctaPath:
      params.action === "rejected"
        ? "/organizer?section=clubs"
        : `/organizer/clubs/${params.clubId}`,
  });
  return { subject, html, text };
}

export function buildEventPublishedEmail(params: {
  eventTitle: string;
  eventSlug: string;
  clubName: string;
  startAt: Date | null;
  endAt: Date | null;
  locationSummary: string;
  tags: string[];
}): RenderedEmailContent {
  const subject = `[${params.clubName}] New Event: ${params.eventTitle}`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "New Campus Event",
    heading: params.eventTitle,
    intro: `${params.clubName} just published a new campus event on Fomous.`,
    details: [
      { label: "Host Club", value: params.clubName },
      { label: "Starts", value: formatVietnamTimestamp(params.startAt) },
      { label: "Ends", value: formatVietnamTimestamp(params.endAt) },
      { label: "Location / Format", value: params.locationSummary },
      ...(params.tags.length > 0
        ? [{ label: "Tags", value: params.tags.join(", ") }]
        : []),
    ],
    ctaLabel: "View Event & Register",
    ctaPath: `/events/${params.eventSlug}`,
  });
  return { subject, html, text };
}

export function buildEventUpdatedEmail(params: {
  eventTitle: string;
  eventSlug: string;
  clubName: string;
  startAt: Date | null;
  endAt: Date | null;
  locationSummary: string;
}): RenderedEmailContent {
  const subject = `[${params.clubName}] Schedule/Location Updated: ${params.eventTitle}`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "Event Schedule Update",
    heading: `${params.eventTitle} has updated details`,
    intro: `${params.clubName} updated the schedule or venue/meeting link for an event you are connected to.`,
    details: [
      { label: "Host Club", value: params.clubName },
      { label: "New Start", value: formatVietnamTimestamp(params.startAt) },
      { label: "New End", value: formatVietnamTimestamp(params.endAt) },
      { label: "Location / Link", value: params.locationSummary },
    ],
    ctaLabel: "Review Updated Details",
    ctaPath: `/events/${params.eventSlug}`,
  });
  return { subject, html, text };
}

export function buildEventCancelledEmail(params: {
  eventTitle: string;
  clubName: string;
  startAt: Date | null;
  reason?: string | null;
}): RenderedEmailContent {
  const subject = `[${params.clubName}] Event Cancelled: ${params.eventTitle}`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "Event Cancelled",
    heading: `${params.eventTitle} was cancelled`,
    intro: `Please note that ${params.clubName}'s scheduled event (${formatVietnamTimestamp(params.startAt)}) has been cancelled.`,
    details: [
      { label: "Event", value: params.eventTitle },
      { label: "Host Club", value: params.clubName },
    ],
    highlightBox: params.reason
      ? { label: "Note", body: params.reason, tone: "warning" }
      : undefined,
    ctaLabel: "Browse Other Events",
    ctaPath: "/events",
  });
  return { subject, html, text };
}

export function buildClubAnnouncementEmail(params: {
  clubName: string;
  senderName: string;
  subject: string;
  message: string;
  eventTitle?: string | null;
  eventSlug?: string | null;
  eventStartAt?: Date | null;
  locationSummary?: string | null;
}): RenderedEmailContent {
  const fullSubject = `[${params.clubName}] ${params.subject}`;
  const details: Array<{ label: string; value: string }> = [
    { label: "From Club", value: params.clubName },
    { label: "Sent By", value: params.senderName },
  ];
  if (params.eventTitle) {
    details.push({ label: "Related Event", value: params.eventTitle });
  }
  if (params.eventStartAt) {
    details.push({
      label: "Schedule",
      value: formatVietnamTimestamp(params.eventStartAt),
    });
  }
  if (params.locationSummary) {
    details.push({ label: "Location", value: params.locationSummary });
  }

  const { html, text } = wrapBrandedEmail({
    eyebrow: "Club Notification",
    heading: params.subject,
    intro: params.message,
    details,
    ctaLabel: params.eventSlug ? "Open Event Details" : "Visit Fomous",
    ctaPath: params.eventSlug ? `/events/${params.eventSlug}` : "/events",
  });
  return { subject: fullSubject, html, text };
}

export function buildClubMemberAddedEmail(params: {
  clubName: string;
  clubSlug: string;
  addedByName: string;
  memberTitle?: string | null;
}): RenderedEmailContent {
  const subject = `Welcome to ${params.clubName} on Fomous`;
  const { html, text } = wrapBrandedEmail({
    eyebrow: "Club Membership",
    heading: `You were added to ${params.clubName}`,
    intro: `${params.addedByName} added you to the member roster of ${params.clubName}. You will receive club announcements and updates about upcoming club events.`,
    details: [
      { label: "Club", value: params.clubName },
      ...(params.memberTitle
        ? [{ label: "Role / Title", value: params.memberTitle }]
        : []),
    ],
    ctaLabel: "View Club Page",
    ctaPath: `/clubs/${params.clubSlug}`,
  });
  return { subject, html, text };
}

export interface DigestEventItem {
  id: string;
  title: string;
  slug: string;
  clubName: string;
  startAt: Date | null;
  locationSummary: string;
}

function digestDayKey(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "TBA";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function formatDigestDayHeading(key: string): string {
  if (key === "TBA") return "Date TBA";
  const [year, month, day] = key.split("-").map(Number);
  const noonUtc = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(noonUtc);
}

export function buildEventDigestEmail(params: {
  recipientName?: string | null;
  events: DigestEventItem[];
}): RenderedEmailContent {
  const count = params.events.length;
  const subject = `[Fomous Digest] ${count} upcoming campus ${count === 1 ? "event" : "events"}`;
  const greeting = params.recipientName?.trim()
    ? `Hi ${params.recipientName.trim()},`
    : "Hi there,";
  const intro = `${greeting} Here are the upcoming events in the next 7 days from clubs you follow on Fomous.`;

  const byDay = new Map<string, DigestEventItem[]>();
  for (const event of params.events) {
    const key = digestDayKey(event.startAt);
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }

  const htmlSections: string[] = [];
  const textSections: string[] = [];
  for (const [dayKey, dayEvents] of byDay) {
    htmlSections.push(
      `<div style="margin:18px 0 8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#003f88;">${escapeHtml(formatDigestDayHeading(dayKey))}</div>`,
    );
    textSections.push(formatDigestDayHeading(dayKey));
    for (const event of dayEvents) {
      const url = resolveActionUrl(`/events/${event.slug}`);
      htmlSections.push(
        `<div style="padding:10px 12px;margin:0 0 8px;background:#f8fafc;border:1px solid #e6e8ec;border-radius:8px;">
          <div style="font-size:14px;font-weight:700;color:#1f2328;"><a href="${escapeHtml(url)}" style="color:#003f88;text-decoration:none;">${escapeHtml(event.title)}</a></div>
          <div style="margin-top:4px;font-size:12px;color:#505965;">${escapeHtml(event.clubName)} · ${escapeHtml(formatVietnamTimestamp(event.startAt))}</div>
          <div style="margin-top:2px;font-size:12px;color:#505965;">${escapeHtml(event.locationSummary)}</div>
        </div>`,
      );
      textSections.push(
        `- ${event.title} (${event.clubName}) — ${formatVietnamTimestamp(event.startAt)} — ${event.locationSummary}\n  ${url}`,
      );
    }
  }

  const { html, text } = wrapBrandedEmail({
    eyebrow: "Weekly Event Digest",
    heading: `Upcoming events (${count})`,
    intro,
    contentHtml: htmlSections.join(""),
    contentText: textSections.join("\n"),
    ctaLabel: "Browse All Events",
    ctaPath: "/events",
  });
  return { subject, html, text };
}

export async function dispatchEmails(
  messages: EmailDispatchMessage[],
): Promise<EmailDispatchSummary> {
  if (messages.length === 0) {
    return { recipientCount: 0, sentCount: 0, loggedCount: 0, failedCount: 0 };
  }

  // Deduplicate recipients case-insensitively by email address
  const deduped = new Map<string, EmailDispatchMessage>();
  for (const msg of messages) {
    const normalizedEmail = msg.recipientEmail.trim().toLowerCase();
    if (!normalizedEmail || !normalizedEmail.includes("@")) continue;
    if (!deduped.has(normalizedEmail)) {
      deduped.set(normalizedEmail, { ...msg, recipientEmail: normalizedEmail });
    }
  }

  const uniqueMessages = Array.from(deduped.values());
  if (uniqueMessages.length === 0) {
    return { recipientCount: 0, sentCount: 0, loggedCount: 0, failedCount: 0 };
  }

  const transportPair = getTransporter();
  let sentCount = 0;
  let loggedCount = 0;
  let failedCount = 0;

  const deliveryRows: Array<{
    recipientUserId: string | null;
    recipientEmail: string;
    subject: string;
    bodyPreview: string;
    templateType: string;
    clubId: string | null;
    eventId: string | null;
    status: "sent" | "logged" | "failed";
    providerMessageId: string | null;
    errorMessage: string | null;
  }> = [];

  const BATCH_SIZE = 10;
  for (let i = 0; i < uniqueMessages.length; i += BATCH_SIZE) {
    const batch = uniqueMessages.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (msg) => {
        const preview = msg.text.replace(/\s+/g, " ").trim().slice(0, 400);
        if (!transportPair) {
          loggedCount += 1;
          return {
            recipientUserId: msg.recipientUserId ?? null,
            recipientEmail: msg.recipientEmail,
            subject: msg.subject,
            bodyPreview: preview || msg.subject,
            templateType: msg.templateType,
            clubId: msg.clubId ?? null,
            eventId: msg.eventId ?? null,
            status: "logged" as const,
            providerMessageId: null,
            errorMessage: null,
          };
        }

        try {
          const info = await transportPair.transporter.sendMail({
            from: transportPair.from,
            to: msg.recipientName
              ? `"${msg.recipientName.replace(/"/g, "")}" <${msg.recipientEmail}>`
              : msg.recipientEmail,
            subject: msg.subject,
            text: msg.text,
            html: msg.html,
          });
          sentCount += 1;
          return {
            recipientUserId: msg.recipientUserId ?? null,
            recipientEmail: msg.recipientEmail,
            subject: msg.subject,
            bodyPreview: preview || msg.subject,
            templateType: msg.templateType,
            clubId: msg.clubId ?? null,
            eventId: msg.eventId ?? null,
            status: "sent" as const,
            providerMessageId: info.messageId ?? null,
            errorMessage: null,
          };
        } catch (err) {
          failedCount += 1;
          return {
            recipientUserId: msg.recipientUserId ?? null,
            recipientEmail: msg.recipientEmail,
            subject: msg.subject,
            bodyPreview: preview || msg.subject,
            templateType: msg.templateType,
            clubId: msg.clubId ?? null,
            eventId: msg.eventId ?? null,
            status: "failed" as const,
            providerMessageId: null,
            errorMessage:
              err instanceof Error ? err.message.slice(0, 300) : "SMTP error",
          };
        }
      }),
    );

    for (const r of results) {
      if (r.status === "fulfilled") {
        deliveryRows.push(r.value);
      }
    }
  }

  if (deliveryRows.length > 0) {
    await createEmailDeliveries(deliveryRows).catch((err) => {
      console.error("[emailService] Failed to persist email_deliveries:", err);
    });
  }

  return {
    recipientCount: uniqueMessages.length,
    sentCount,
    loggedCount,
    failedCount,
  };
}
