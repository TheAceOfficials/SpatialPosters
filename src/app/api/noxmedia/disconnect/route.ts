import { NextRequest } from "next/server"
import { z } from "zod"
import { requireAdminToken, isSameOrigin, adminAuthResponse, originMismatchResponse } from "@/lib/auth"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { readJsonBody, BodyTooLargeError } from "@/lib/read-body"
import { disconnectNoxMedia } from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

const disconnectSchema = z.object({
  clearData: z.boolean().optional(),
})

/**
 * POST /api/noxmedia/disconnect (PIN/admin-guarded) { clearData?: boolean }
 * Revokes the sync token immediately. Synced quality data is kept (but no
 * longer served by detect) unless clearData is true.
 */
export async function POST(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  // Credential issuance/revocation is fail-closed (like wipe-all):
  // on a public instance with no PIN/admin token this stays locked.
  if (!requireAdminToken(req)) return adminAuthResponse()
  if (!isSameOrigin(req)) return originMismatchResponse()
  let body: unknown = {}
  try {
    body = await readJsonBody(req, 10_000)
  } catch (e) {
    if (e instanceof BodyTooLargeError) return Response.json({ error: "Request body too large" }, { status: 413 })
    body = {}
  }
  const parsed = disconnectSchema.safeParse(body ?? {})
  const clearData = parsed.success ? parsed.data.clearData === true : false
  await disconnectNoxMedia(clearData)
  return Response.json({ ok: true, connected: false, clearedData: clearData })
}
