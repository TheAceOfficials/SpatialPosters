import { NextRequest } from "next/server"
import { checkAdminToken, adminAuthResponse } from "@/lib/auth"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { detectQuality } from "@/lib/noxmedia-quality"

export const dynamic = "force-dynamic"

/**
 * GET /api/noxmedia/detect?tmdbId=123&type=movie&imdbId=tt1234567
 * (PIN/admin-guarded)
 *
 * One store read against the last synced snapshot — works while NoxMedia
 * is off. Matches by tmdbId+type first, then imdbId. The response carries
 * the synced enums plus the mapped editor badge values
 * (manualQuality / badgeFormat); the user can still tweak before saving.
 */
export async function GET(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "noxmedia")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  if (!checkAdminToken(req)) return adminAuthResponse()
  const params = new URL(req.url).searchParams
  const tmdbRaw = params.get("tmdbId")
  const tmdbId = tmdbRaw ? Number(tmdbRaw) : undefined
  const typeRaw = params.get("type")
  const type = typeRaw === "movie" || typeRaw === "tv" ? typeRaw : undefined
  const imdbRaw = params.get("imdbId")
  const imdbId = imdbRaw && /^tt\d{7,10}$/.test(imdbRaw) ? imdbRaw : undefined
  if (!(tmdbId && Number.isInteger(tmdbId) && tmdbId > 0 && type) && !imdbId) {
    return Response.json(
      { error: "Provide tmdbId + type (movie|tv) and/or a valid imdbId" },
      { status: 400 },
    )
  }
  const result = await detectQuality({
    tmdbId: tmdbId && Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : undefined,
    type,
    imdbId,
  })
  return Response.json(result)
}
