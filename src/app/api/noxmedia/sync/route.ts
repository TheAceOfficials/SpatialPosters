import { NextRequest } from "next/server"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { readJsonBody, BodyTooLargeError } from "@/lib/read-body"
import {
  SYNC_MAX_BODY_BYTES,
  isSyncTokenValid,
  parseSyncPayload,
  recordSyncError,
  syncTitles,
} from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

function bearerToken(req: NextRequest): string | null {
  const header = req.headers.get("authorization")
  if (!header) return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

/**
 * POST /api/noxmedia/sync
 * Authorization: Bearer <sync token>
 * Body: { titles: [{ tmdbId, type, imdbId?, resolution, format, fileCount }] }
 *
 * Full-snapshot replace of the synced quality library. Strict schema with
 * unknown fields dropped; only id + quality data is stored. No URL from the
 * payload is ever fetched.
 */
export async function POST(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia-sync")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  const token = bearerToken(req)
  if (!(await isSyncTokenValid(token))) {
    return Response.json({ error: "Invalid or revoked sync token" }, { status: 401 })
  }
  let body: unknown
  try {
    body = await readJsonBody(req, SYNC_MAX_BODY_BYTES)
  } catch (e) {
    if (e instanceof BodyTooLargeError) {
      await recordSyncError(token, "Sync payload too large")
      return Response.json({ error: "Request body too large" }, { status: 413 })
    }
    await recordSyncError(token, "Sync sent invalid JSON")
    return Response.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  const parsed = parseSyncPayload(body)
  if (!parsed.ok) {
    await recordSyncError(token, `Sync payload failed validation (${parsed.error})`)
    return Response.json({ error: "Validation failed", details: parsed.error }, { status: 400 })
  }
  const { titles, skipped, firstError } = parsed.parsed
  if (titles.length === 0 && skipped > 0) {
    // Every entry was unusable: surface the failing field instead of
    // wiping the stored library with an empty snapshot.
    await recordSyncError(token, `Sync payload failed validation (${firstError})`)
    return Response.json({ error: "Validation failed", details: firstError }, { status: 400 })
  }
  const result = await syncTitles(token, titles)
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status })
  }
  if (skipped > 0) {
    await recordSyncError(
      token,
      `Synced with ${skipped} title(s) skipped (${firstError})`,
    )
  }
  return Response.json({ stored: result.stored, skipped, syncedAt: result.syncedAt })
}
