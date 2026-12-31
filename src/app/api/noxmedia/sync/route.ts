import { NextRequest } from "next/server"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { readJsonBody, BodyTooLargeError } from "@/lib/read-body"
import {
  SYNC_MAX_BODY_BYTES,
  isSyncTokenValid,
  noxMediaSyncSchema,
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
  const parsed = noxMediaSyncSchema.safeParse(body)
  if (!parsed.success) {
    await recordSyncError(token, "Sync payload failed validation")
    return Response.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 },
    )
  }
  const result = await syncTitles(token, parsed.data.titles)
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status })
  }
  return Response.json({ stored: result.stored, syncedAt: result.syncedAt })
}
