import { NextRequest } from "next/server"
import { getAll, getById, upsert, removeAll } from "@/lib/store"
import { rateLimit, rateLimitKey, rateLimitResponse } from "@/lib/rate-limit"
import { cacheInvalidate, cacheInvalidatePosterData, cacheInvalidatePosterDataFor } from "@/lib/cache"
import { bumpCatalogEpoch } from "@/lib/catalog-epoch"
import { mappingSchema } from "@/lib/validation"
import { checkAdminToken, requireAdminToken, isSameOrigin, adminAuthResponse, originMismatchResponse } from "@/lib/auth"
import { getWarmupCatalogs } from "@/lib/catalog-definitions"
import { getServerDefaultsReady } from "@/lib/server-defaults"
import { buildStremioPosterUrl } from "@/lib/stremio-poster-url"
import { resolveRequestApiKey } from "@/lib/tmdb"
import { createLogger } from "@/lib/logger"
import { readJsonBody, BodyTooLargeError, DEFAULT_MAX_BODY_BYTES } from "@/lib/read-body"

const log = createLogger("mappings")

export async function GET(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "mappings")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  // Fail-open senza ADMIN_TOKEN (istanza pubblica HF Spaces); fail-closed con token.
  if (!checkAdminToken(req)) return adminAuthResponse()
  const mappings = await getAll()
  return Response.json({ mappings })
}

export async function POST(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "mappings")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  if (!checkAdminToken(req)) return adminAuthResponse()
  if (!isSameOrigin(req)) return originMismatchResponse()
  let body: unknown
  try {
    body = await readJsonBody(req, DEFAULT_MAX_BODY_BYTES)
  } catch (e) {
    if (e instanceof BodyTooLargeError) return Response.json({ error: "Request body too large" }, { status: 413 })
    return Response.json({ error: "Invalid JSON body" }, { status: 400 })
  }
  const parsed = mappingSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 })
  }
  // Poster non-clean ha già testo → logo non applicabile (WYSIWYG: logo solo se iso_639_1 === null)
  const isPosterClean = parsed.data.language === null || parsed.data.language === undefined
  const newMapping = {
    ...parsed.data,
    logoPath: isPosterClean ? (parsed.data.logoPath ?? null) : null,
    originalPosterPath: parsed.data.originalPosterPath ?? null,
    language: parsed.data.language ?? null,
    genreName: parsed.data.genreName ?? undefined,
    voteAverage: parsed.data.voteAverage ?? undefined,
    trendRank: parsed.data.trendRank ?? undefined,
    trendPeriod: parsed.data.trendPeriod ?? undefined,
    tvType: parsed.data.tvType ?? undefined,
    tvStatus: parsed.data.tvStatus ?? undefined,
    accentColor: parsed.data.accentColor ?? undefined,
    badgeExtra: parsed.data.badgeExtra ?? undefined,
    badgeRank: parsed.data.badgeRank ?? undefined,
    badgeLabel: parsed.data.badgeLabel ?? undefined,
    animeRank: parsed.data.animeRank ?? undefined,
    customBadge: parsed.data.customBadge ?? undefined,
    releaseDate: parsed.data.releaseDate ?? undefined,
    firstAirDate: parsed.data.firstAirDate ?? undefined,
    backdropPath: parsed.data.backdropPath ?? null,
    logoDisabled: parsed.data.logoDisabled ?? undefined,
    networkLogoPath: parsed.data.networkLogoPath ?? null,
    networkLogoName: parsed.data.networkLogoName ?? null,
    episodeGroupId: parsed.data.episodeGroupId ?? undefined,
    updatedAt: new Date().toISOString(),
  }

  await upsert(newMapping)

  // Invalidazione mirata al mapping salvato, non globale (i default impattano
  // tutto, un singolo mapping solo il suo poster/badge).
  cacheInvalidatePosterDataFor(parsed.data.mediaType, parsed.data.tmdbId)
  // Bump epoch cataloghi (F3): invalida cross-instance — la cacheInvalidate
  // sopra non raggiunge le altre istanze serverless.
  await bumpCatalogEpoch()
  // Il meta videos (Stremio) dipende da episodeGroupId: invalidare anche i
  // meta cache (tags stremio/meta) altrimenti dopo un cambio ordinamento
  // si serve lo stale 12h e l'utente vede ancora le stagioni vecchie.
  cacheInvalidate("stremio")
  // Warm poster cache — impopola cache TMDB + poster prima che Stremio/utenti richiedano.
  // Guardia VERCEL (fix M11): il self-fetch su 127.0.0.1 non esiste su Vercel
  // serverless; prima il warmup falliva sempre e loggava warning ingannevoli.
  if (!process.env.VERCEL) {
    const internalOrigin = `http://127.0.0.1:${process.env.PORT || "3000"}`
    void (async () => {
      const savedMapping = await getById(parsed.data.mediaType, parsed.data.tmdbId)
      const warmUrl = buildStremioPosterUrl({
        origin: internalOrigin,
        type: parsed.data.mediaType === "tv" ? "series" : "movie",
        id: parsed.data.tmdbId,
        defaults: await getServerDefaultsReady(),
        mapping: savedMapping,
        lang: parsed.data.language || "it",
      })
      await fetch(warmUrl, { signal: AbortSignal.timeout(25000) })
    })().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      log.warn("Poster warmup failed", { error: message })
    })
    // Warm catalog cache — ricostruisci cataloghi principali in background.
    // Fix M11: la chiave TMDB della richiesta viene inoltrata — senza, i
    // cataloghi keyed (JW) venivano cachati vuoti per 60s sotto la cache
    // key `aknone` che nessuna richiesta reale riusa. La chiave viaggia
    // nell'header x-api-key (policy di tmdb.ts) e non nella query string,
    // anche se il self-fetch è su loopback: così l'URL resta pulito nei log.
    const requestApiKey = resolveRequestApiKey(req)
    const warmHeaders: HeadersInit | undefined = requestApiKey ? { "x-api-key": requestApiKey } : undefined
    for (const catalog of getWarmupCatalogs()) {
      const catalogUrl = `${internalOrigin}/catalog/${catalog.type}/${catalog.id}.json`
      void fetch(catalogUrl, { signal: AbortSignal.timeout(15000), headers: warmHeaders }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error)
        log.warn("Catalog warmup failed", { catalog: catalog.id, error: message })
      })
    }
  }
  return Response.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const rl = await rateLimit(rateLimitKey(req), "mappings")
  if (!rl.ok) return rateLimitResponse(rl.retAfter)
  // Wipe-all: richiede SEMPRE admin token, anche su istanze pubbliche senza
  // ADMIN_TOKEN configurato (fail-closed). Nessun client lo invoca.
  if (!requireAdminToken(req)) return adminAuthResponse()
  if (!isSameOrigin(req)) return originMismatchResponse()
  await removeAll()
  cacheInvalidatePosterData()
  await bumpCatalogEpoch()
  return Response.json({ ok: true })
}
