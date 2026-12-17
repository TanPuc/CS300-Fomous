import type { NextRequest } from "next/server";
import {
  findClubById,
  findClubBySlug,
  findTagById,
  findTagBySlug,
  type Club,
  type Tag,
} from "@/database";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError } from "@/server/http";

export async function parseJsonObject(request: NextRequest): Promise<
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: ReturnType<typeof privateJsonError> }
> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      ok: false,
      response: privateJsonError(400, "INVALID_JSON", "Request body must be valid JSON."),
    };
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      response: privateJsonError(400, "INVALID_BODY", "Request body must be a JSON object."),
    };
  }

  return { ok: true, body: raw as Record<string, unknown> };
}

export function findUnknownKeys(
  body: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>,
): string[] {
  return Object.keys(body).filter((key) => !allowedKeys.has(key));
}

export async function resolveVerifiedClub(idOrSlug: string): Promise<Club | null> {
  const trimmed = idOrSlug.trim();
  if (!trimmed) return null;
  const club = isUuid(trimmed)
    ? await findClubById(trimmed)
    : await findClubBySlug(trimmed);
  if (!club || club.status !== "verified") {
    return null;
  }
  return club;
}

export async function resolveActiveTag(idOrSlug: string): Promise<Tag | null> {
  const trimmed = idOrSlug.trim();
  if (!trimmed) return null;
  const tag = isUuid(trimmed)
    ? await findTagById(trimmed)
    : await findTagBySlug(trimmed);
  if (!tag || !tag.isActive) {
    return null;
  }
  return tag;
}
