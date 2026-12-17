import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "../client";
import {
  mediaAssets,
  type MediaAsset,
  type MediaPurpose,
  type NewMediaAsset,
} from "../schema";

export type MediaAssetMeta = Omit<MediaAsset, "data">;

const mediaMetaColumns = {
  id: mediaAssets.id,
  purpose: mediaAssets.purpose,
  eventId: mediaAssets.eventId,
  uploadedBy: mediaAssets.uploadedBy,
  originalFilename: mediaAssets.originalFilename,
  mimeType: mediaAssets.mimeType,
  sizeBytes: mediaAssets.sizeBytes,
  width: mediaAssets.width,
  height: mediaAssets.height,
  createdAt: mediaAssets.createdAt,
} as const;

export async function createMediaAsset(
  input: Omit<NewMediaAsset, "purpose"> & { purpose: MediaPurpose },
): Promise<MediaAssetMeta> {
  const [created] = await db
    .insert(mediaAssets)
    .values(input)
    .returning(mediaMetaColumns);
  return created;
}

export async function findMediaAssetById(
  id: string,
): Promise<MediaAsset | null> {
  const [asset] = await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.id, id))
    .limit(1);
  return asset ?? null;
}

export async function attachMediaAssetsToEvent(
  assetIds: string[],
  eventId: string,
  uploadedBy?: string,
): Promise<void> {
  const uniqueIds = Array.from(new Set(assetIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const conditions = [inArray(mediaAssets.id, uniqueIds), isNull(mediaAssets.eventId)];
  if (uploadedBy) {
    conditions.push(eq(mediaAssets.uploadedBy, uploadedBy));
  }

  await db
    .update(mediaAssets)
    .set({ eventId })
    .where(and(...conditions));
}

export async function deleteMediaAsset(id: string): Promise<MediaAssetMeta | null> {
  const [deleted] = await db
    .delete(mediaAssets)
    .where(eq(mediaAssets.id, id))
    .returning(mediaMetaColumns);
  return deleted ?? null;
}
