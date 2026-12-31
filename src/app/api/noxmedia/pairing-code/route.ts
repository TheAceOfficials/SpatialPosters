import { NextRequest } from "next/server"
import { requireAdminToken, isSameOrigin, adminAuthResponse, originMismatchResponse } from "@/lib/auth"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { createPairingCode } from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

/**
 * POST /api/noxmedia/pairing-code (PIN/admin-guarded)
 * Generates a single-use pairing code (NX-####-####, 10 minute expiry).
 * Only its salted hash is stored; generating a new code replaces the old one.
 */
export async function POST(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  // Credential issuance/revocation is fail-closed (like wipe-all):
  // on a public instance with no PIN/admin token this stays locked.
  if (!requireAdminToken(req)) return adminAuthResponse()
  if (!isSameOrigin(req)) return originMismatchResponse()
  const { code, expiresAt } = await createPairingCode()
  return Response.json({ code, expiresAt })
}
