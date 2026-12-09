import { createHmac, timingSafeEqual } from "node:crypto";

type GoogleOAuthState = {
  eventId: string;
  returnTo: string;
  uid: string;
  ts: number;
};

function getStateSecret() {
  const secret =
    process.env.GOOGLE_OAUTH_STATE_SECRET ||
    process.env.AUTH0_SECRET ||
    process.env.AUTH0_CLIENT_SECRET;
  if (!secret) throw new Error("Missing state secret");
  return secret;
}

function sign(value: string) {
  return createHmac("sha256", getStateSecret()).update(value).digest("base64url");
}

export function encodeGoogleOAuthState(state: GoogleOAuthState) {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  const sig = sign(payload);
  return `${payload}.${sig}`;
}

export function decodeGoogleOAuthState(raw: string): GoogleOAuthState {
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) throw new Error("Invalid state");
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Invalid state signature");
  }
  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as GoogleOAuthState;
  if (!parsed.eventId || !parsed.uid || !parsed.returnTo || !parsed.ts) {
    throw new Error("Invalid state payload");
  }
  // 15 minute expiry
  if (Date.now() - parsed.ts > 15 * 60 * 1000) {
    throw new Error("State expired");
  }
  return parsed;
}

export function sanitizeReturnTo(value: string | null | undefined) {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
