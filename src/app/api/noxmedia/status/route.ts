import { NextRequest } from "next/server"
import { checkAdminToken, adminAuthResponse } from "@/lib/auth"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { getNoxMediaStatus } from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

/**
 * GET /api/noxmedia/status (PIN/admin-guarded)
 * Connection state for the settings section and the diagnostics row.
 * Never exposes the pairing code or token (only hashes are stored anyway).
 */
export async function GET(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  if (!checkAdminToken(req)) return adminAuthResponse()
  return Response.json(await getNoxMediaStatus())
}
