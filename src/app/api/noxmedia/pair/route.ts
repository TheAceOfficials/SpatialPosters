import { NextRequest } from "next/server"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { readJsonBody, BodyTooLargeError } from "@/lib/read-body"
import { noxMediaPairSchema, pairWithCode } from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

/**
 * POST /api/noxmedia/pair { code }
 * Exchanges a single-use pairing code (generated in PIN-guarded settings)
 * for the sync token. The token is returned exactly once, to NoxMedia;
 * only its hash is stored.
 */
export async function POST(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia-pair")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  let body: unknown
  try {
    body = await readJsonBody(req, 10_000)
  } catch (e) {
    if (e instanceof BodyTooLargeError) return Response.json({ error: "Request body too large" }, { status: 413 })
    return Response.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  const parsed = noxMediaPairSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Invalid pairing code" }, { status: 400 })
  }
  const result = await pairWithCode(parsed.data.code)
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status })
  }
  return Response.json({ token: result.token })
}
