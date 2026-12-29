import type { NextRequest } from "next/server"
import { cacheGet, cacheGetStale, cacheSet } from "@/lib/cache"
import { createLogger } from "@/lib/logger"
import { envWithFallback } from "@/lib/env-compat"
import { isR2Configured, getR2Poster, putR2Poster, deleteR2Poster, getR2PublicUrl, checkR2PublicPoster } from "@/lib/r2-storage"
import { isImgBBConfigured, uploadToImgBB, getImgBBCachedUrl, getImgBBCachedUrlAsync, setImgBBCachedUrlAsync } from "@/lib/imgbb-storage"
import { isCloudinaryConfigured, uploadToCloudinary, buildCloudinaryPublicId, getCloudinaryCachedUrl, getCloudinaryCachedUrlAsync, setCloudinaryCachedUrlAsync } from "@/lib/cloudinary-storage"
import { isImageKitConfigured, uploadToImageKit, getImageKitCachedUrl, getImageKitCachedUrlAsync, setImageKitCachedUrlAsync } from "@/lib/imagekit-storage"
import { hashKey } from "@/lib/poster-render-helpers"

const log = createLogger("poster-cache")

export type ExternalStorageProvider = "imagekit" | "cloudinary" | "imgbb"

/**
 * External poster storage priority: ImageKit first when configured (free
 * tier has no upload rate limit, unlike ImgBB), then Cloudinary, then
 * ImgBB as fallback. R2 stays a parallel write/read path as before.
 */
export function externalStorageProviderOrder(configured: {
  imagekit: boolean
  cloudinary: boolean
  imgbb: boolean
}): ExternalStorageProvider[] {
  const order: ExternalStorageProvider[] = []
  if (configured.imagekit) order.push("imagekit")
  if (configured.cloudinary) order.push("cloudinary")
  if (configured.imgbb) order.push("imgbb")
  return order
}

export const POSTER_REFRESH_PARAM = "__poster_refresh"

const POSTER_CACHE_CONTROL = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800"
const POSTER_IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, s-maxage=31536000, immutable"
const PREVIEW_CACHE_CONTROL = "no-cache, no-store, must-revalidate, max-age=0"

export interface PosterCachePayload {
  readonly buffer: Buffer
  readonly etag: string
}

// TTL dei poster dinamici (non-mappati, composti al volo): default 7 giorni.
// Prima era 6h: ogni poster di catalogo veniva ri-renderizzato ~4 volte al
// giorno per combinazione di config/lingua/formato, ed è il costo CPU
// dominante su Vercel. Rank/rating non cambiano così in fretta da giustificare
// 6h; una settimana di staleness è il compromesso scelto.
// Sovrascrivibile via env a module level (un cambio richiede restart).
// Gli header Cache-Control/Surrogate derivano dallo STESSO valore del TTL di
// storage: l'header HTTP non può mentire rispetto a quanto resta in cache
// (coerente con fix M3).
const DYNAMIC_POSTER_TTL_DEFAULT_SEC = 7 * 24 * 60 * 60
const DYNAMIC_POSTER_TTL_SEC = (() => {
  const raw = envWithFallback("DYNAMIC_POSTER_TTL_MS")
  const n = raw ? parseInt(raw, 10) : DYNAMIC_POSTER_TTL_DEFAULT_SEC * 1000
  // Clamp 5min–30 giorni: sotto i 5 minuti la CDN martellerebbe il render
  // pipeline, sopra i 30 giorni i dati dinamici (rank, IMDb Top 250)
  // diventano troppo stantii.
  return Number.isFinite(n) && n >= 5 * 60 * 1000 && n <= 30 * 24 * 60 * 60 * 1000
    ? Math.round(n / 1000)
    : DYNAMIC_POSTER_TTL_DEFAULT_SEC
})()

// Jitter deterministico anti-thundering-herd: il TTL dinamico varia ±10% in
// base all'hash FNV-1a della cache key. Deterministico (mai Math.random):
// stessa key → stesso TTL su tutte le istanze e tra header HTTP e storage,
// così le scadenze di un catalogo intero non collassano nello stesso istante.
const DYNAMIC_TTL_JITTER_PCT = 10

export function dynamicPosterTtlSec(cacheKey: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < cacheKey.length; i++) {
    h ^= cacheKey.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  const pct = ((h >>> 0) % (2 * DYNAMIC_TTL_JITTER_PCT + 1)) - DYNAMIC_TTL_JITTER_PCT
  return Math.round((DYNAMIC_POSTER_TTL_SEC * (100 + pct)) / 100)
}

export function dynamicPosterTtlMs(cacheKey: string): number {
  return dynamicPosterTtlSec(cacheKey) * 1000
}

function dynamicCacheControl(ttlSec: number): string {
  return `public, max-age=${ttlSec}, s-maxage=${ttlSec}, stale-while-revalidate=86400`
}

function dynamicSurrogate(ttlSec: number): string {
  return `max-age=${ttlSec}, stale-while-revalidate=86400`
}

const POSTER_DYNAMIC_CACHE_CONTROL = dynamicCacheControl(DYNAMIC_POSTER_TTL_SEC)
const POSTER_CDN_CACHE_CONTROL = POSTER_CACHE_CONTROL
const DYNAMIC_SURROGATE = dynamicSurrogate(DYNAMIC_POSTER_TTL_SEC)


export type PosterHeaders = Readonly<Record<string, string>>

export interface ImmutablePosterRequestState {
  readonly hasMapping?: boolean
  readonly isRotating?: boolean
  readonly mappingVersionMatches?: boolean
}

const inflight = new Map<string, Promise<PosterCachePayload | null>>()

const refreshInFlight = new Set<string>()
const lastRefreshAt = new Map<string, number>()
const MIN_REFRESH_INTERVAL_MS = 60_000
const MAX_REFRESH_TRACKED = 500

// Se un render in flight muore (crash/timeout serverless) senza chiamare la
// funzione di completamento, la promise resterebbe appesa nella map per sempre
// bloccando ogni richiesta successiva con la stessa cache key su await.
// Timeout difensivo: dopo N secondi risolve con null e libera la map.
const INFLIGHT_TIMEOUT_MS = 60_000

export function normalizePosterCacheParams(searchParams: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams(searchParams)
  params.delete("rv")
  params.delete("v")
  params.delete(POSTER_REFRESH_PARAM)
  return params
}

export function isPosterRefreshRequest(searchParams: URLSearchParams): boolean {
  return searchParams.get(POSTER_REFRESH_PARAM) === "1"
}

export function isImmutablePosterRequest(searchParams: URLSearchParams, state: ImmutablePosterRequestState = {}): boolean {
  if (!searchParams.has("rv") || state.isRotating) return false
  // Senza mapping il poster NON può essere immutable per un anno: viene composto
  // al volo con dati dinamici (rank JustWatch, premi, IMDb Top 250) che cambiano
  // di settimana in settimana — un header immutable li congelerebbe alla CDN.
  // Con mapping, l'immutable richiede anche che il versionamento del mapping
  // (mv) corrisponda, altrimenti la cache edge può servire un poster stantio.
  return state.hasMapping === true && state.mappingVersionMatches === true
}

export type PosterImageFormat = "jpeg" | "webp" | "avif"

const FORMAT_MIME_TYPES: Record<PosterImageFormat, string> = {
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
}

export function resolveImageFormat(acceptHeader?: string | null, queryFmt?: string | null): PosterImageFormat {
  if (queryFmt) {
    const q = queryFmt.toLowerCase()
    if (q === "webp") return "webp"
    if (q === "avif") return "avif"
    if (q === "jpeg" || q === "jpg") return "jpeg"
  }
  if (!acceptHeader) return "jpeg"
  const accept = acceptHeader.toLowerCase()
  // Mai AVIF via Accept: l'encode AVIF costa 3-5× il webp e ogni formato in
  // più frammenta cache/render (stesso poster reso 3 volte). I client che
  // accettano AVIF accettano anche WebP; AVIF resta solo su richiesta
  // esplicita ?fmt=avif qui sopra.
  if (accept.includes("image/webp")) return "webp"
  return "jpeg"
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "ETag, Cache-Control",
  "Vary": "Accept",
}

export function posterHeaders(etag: string, immutable: boolean, isPreview: boolean = false, dynamic: boolean = false, format: PosterImageFormat = "jpeg", dynamicTtlSec?: number): PosterHeaders {
  const contentType = FORMAT_MIME_TYPES[format] || "image/jpeg"
  if (isPreview) {
    return {
      ...CORS_HEADERS,
      "Content-Type": contentType,
      "Cache-Control": PREVIEW_CACHE_CONTROL,
      "Pragma": "no-cache",
      "Expires": "0",
      "ETag": etag,
    }
  }
  const dynControl = dynamicTtlSec !== undefined ? dynamicCacheControl(dynamicTtlSec) : POSTER_DYNAMIC_CACHE_CONTROL
  const cacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CACHE_CONTROL
  const cdnCacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CDN_CACHE_CONTROL
  const surrogate = immutable ? "max-age=31536000" : dynamic ? (dynamicTtlSec !== undefined ? dynamicSurrogate(dynamicTtlSec) : DYNAMIC_SURROGATE) : "max-age=86400, stale-while-revalidate=604800"
  return {
    ...CORS_HEADERS,
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "CDN-Cache-Control": cdnCacheControl,
    "Surrogate-Control": surrogate,
    "ETag": etag,
  }
}

export function posterNotModifiedHeaders(etag: string, immutable: boolean, dynamic: boolean = false, dynamicTtlSec?: number): PosterHeaders {
  const dynControl = dynamicTtlSec !== undefined ? dynamicCacheControl(dynamicTtlSec) : POSTER_DYNAMIC_CACHE_CONTROL
  const cacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CACHE_CONTROL
  const cdnCacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CDN_CACHE_CONTROL
  const surrogate = immutable ? "max-age=31536000" : dynamic ? (dynamicTtlSec !== undefined ? dynamicSurrogate(dynamicTtlSec) : DYNAMIC_SURROGATE) : "max-age=86400, stale-while-revalidate=604800"
  return {
    ...CORS_HEADERS,
    "Cache-Control": cacheControl,
    "CDN-Cache-Control": cdnCacheControl,
    "Surrogate-Control": surrogate,
    "ETag": etag,
  }
}

export function posterResponse(payload: PosterCachePayload, immutable: boolean, isPreview: boolean = false, dynamic: boolean = false, format: PosterImageFormat = "jpeg", dynamicTtlSec?: number): Response {
  return new Response(new Uint8Array(payload.buffer), { headers: posterHeaders(payload.etag, immutable, isPreview, dynamic, format, dynamicTtlSec) })
}

/**
 * Redirect verso lo storage esterno (ImgBB/Cloudinary/R2 pubblico).
 * DEVE essere cacheabile dalla CDN: un 307 senza Cache-Control non viene
 * mai cachato dall'edge, quindi ogni richiesta poster ri-invoca la funzione
 * serverless (rate-limit + lookup KV) anche a render già salvato — è il
 * leak CPU principale su Vercel. Con s-maxage/SWR allineati al tipo di
 * poster (dinamico vs mappato vs immutable) la CDN serve il redirect
 * senza toccare la funzione fino a scadenza.
 */
export function posterRedirectResponse(url: string, immutable: boolean = false, dynamic: boolean = false, dynamicTtlSec?: number): Response {
  const dynControl = dynamicTtlSec !== undefined ? dynamicCacheControl(dynamicTtlSec) : POSTER_DYNAMIC_CACHE_CONTROL
  const cacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CACHE_CONTROL
  const cdnCacheControl = immutable ? POSTER_IMMUTABLE_CACHE_CONTROL : dynamic ? dynControl : POSTER_CDN_CACHE_CONTROL
  const surrogate = immutable ? "max-age=31536000" : dynamic ? (dynamicTtlSec !== undefined ? dynamicSurrogate(dynamicTtlSec) : DYNAMIC_SURROGATE) : "max-age=86400, stale-while-revalidate=604800"
  return new Response(null, {
    status: 307,
    headers: {
      ...CORS_HEADERS,
      Location: url,
      "Cache-Control": cacheControl,
      "CDN-Cache-Control": cdnCacheControl,
      "Surrogate-Control": surrogate,
    },
  })
}

export function makeR2ObjectKey(cacheKey: string, format: PosterImageFormat = "jpeg"): string {
  return `posters/${hashKey(cacheKey)}.${format}`
}

export function readCachedPoster(cacheKey: string): { readonly payload: PosterCachePayload | null; readonly stale: boolean } {
  const cached = cacheGetStale<Buffer>(cacheKey)
  const cachedHeaders = cacheGetStale<{ etag: string }>(`${cacheKey}:headers`)
  if (!cached.data || !cachedHeaders.data) return { payload: null, stale: false }
  return {
    payload: { buffer: cached.data, etag: cachedHeaders.data.etag },
    stale: cached.stale || cachedHeaders.stale,
  }
}

export async function readCachedPosterAsync(
  cacheKey: string,
  format: PosterImageFormat = "jpeg"
): Promise<{ readonly payload: PosterCachePayload | null; readonly imgbbUrl?: string | null; readonly stale: boolean }> {
  // 1. Check L1 in-memory cache
  const local = readCachedPoster(cacheKey)
  if (local.payload) {
    const memoryImgbbUrl = getImageKitCachedUrl(cacheKey) || getCloudinaryCachedUrl(cacheKey) || getImgBBCachedUrl(cacheKey)
    return { ...local, imgbbUrl: memoryImgbbUrl }
  }

  // 2. Check ImageKit storage cache (persistent URL, first priority)
  if (isImageKitConfigured()) {
    const ikUrl = await getImageKitCachedUrlAsync(cacheKey)
    if (ikUrl) {
      log.debug("ImageKit poster cache hit (URL ready)", { cacheKey, imagekitUrl: ikUrl })
      return { payload: null, imgbbUrl: ikUrl, stale: false }
    }
  }

  // 3. Check Cloudinary storage cache (persistent URL)
  if (isCloudinaryConfigured()) {
    const cUrl = await getCloudinaryCachedUrlAsync(cacheKey)
    if (cUrl) {
      log.debug("Cloudinary poster cache hit (URL ready)", { cacheKey, cloudinaryUrl: cUrl })
      return { payload: null, imgbbUrl: cUrl, stale: false }
    }
  }

  // 4. Check ImgBB free image storage cache (persistent URL from KV / RAM)
  if (isImgBBConfigured()) {
    const imgbbUrl = await getImgBBCachedUrlAsync(cacheKey)
    if (imgbbUrl) {
      log.debug("ImgBB poster cache hit (URL ready)", { cacheKey, imgbbUrl })
      return { payload: null, imgbbUrl, stale: false }
    }
  }

  // 5. Check Cloudflare R2 storage cache
  if (isR2Configured()) {
    const r2Key = makeR2ObjectKey(cacheKey, format)
    // Con public domain configurato: HEAD leggero e redirect cacheabile
    // (campo imgbbUrl riusato come redirect URL generico), senza scaricare
    // il buffer nella funzione. 404 certo = miss, si va al render senza
    // sprecare una GET S3. Errore di rete/dominio = fallback buffer sotto.
    const r2PublicUrl = getR2PublicUrl(r2Key)
    if (r2PublicUrl) {
      const check = await checkR2PublicPoster(r2Key)
      if (check === "exists") {
        log.debug("R2 poster cache hit (public URL redirect)", { cacheKey, r2Key })
        return { payload: null, imgbbUrl: r2PublicUrl, stale: false }
      }
      if (check === "missing") {
        return { payload: null, imgbbUrl: null, stale: false }
      }
    }
    const r2Result = await getR2Poster(r2Key)
    if (r2Result) {
      const payload: PosterCachePayload = {
        buffer: r2Result.buffer,
        etag: r2Result.etag,
      }
      // Populate L1 memory cache (skipping re-upload to R2)
      writeCachedPoster(cacheKey, payload, undefined, format, true)
      log.debug("R2 poster cache hit", { cacheKey, r2Key })
      return { payload, imgbbUrl: null, stale: false }
    }
  }

  return { payload: null, imgbbUrl: null, stale: false }
}

// Poster non-mappati (composti al volo con dati dinamici): TTL esplicito
// (fix M3). Il TTL dinamico (default 7 giorni, jitter ±10% per cache key) è
// definito in testa al modulo e genera anche gli header dynamic, così header
// HTTP, cache in memoria e registry URL dello storage esterno restano
// sincronizzati sulla stessa scadenza.
// Nota: il flag `dynamic` è esplicito perché la route passa sempre un
// mappingTag (per invalidazione/topLight) anche per i poster non-mappati —
// derivare il TTL dal mappingTag lo rendeva di fatto sempre undefined.

export function writeCachedPoster(
  cacheKey: string,
  payload: PosterCachePayload,
  mappingTag?: string,
  format: PosterImageFormat = "jpeg",
  skipExternal: boolean = false,
  topLight?: boolean,
  dynamic: boolean = false
): void {
  const tags = mappingTag ? ["poster", mappingTag] : ["poster"]
  // TTL esplicito solo per i non-mappati: per i mappati resta il refresh
  // schedulato giornaliero (immutable per un anno alla CDN, invalido per tag).
  const ttl = dynamic ? dynamicPosterTtlMs(cacheKey) : undefined
  cacheSet(cacheKey, payload.buffer, tags, ttl)
  cacheSet(`${cacheKey}:headers`, { etag: payload.etag }, tags, ttl)

  if (!skipExternal) {
    const providers = externalStorageProviderOrder({
      imagekit: isImageKitConfigured(),
      cloudinary: isCloudinaryConfigured(),
      imgbb: isImgBBConfigured(),
    })
    if (providers.length > 0) {
      let mediaType: "movie" | "tv" | undefined
      let tmdbId: number | undefined
      if (mappingTag?.startsWith("poster:")) {
        const parts = mappingTag.split(":")
        if (parts.length === 3) {
          mediaType = parts[1] as "movie" | "tv"
          tmdbId = parseInt(parts[2], 10)
          if (!Number.isFinite(tmdbId)) tmdbId = undefined
        }
      }

      const attachToMapping = async (url: string, provider: ExternalStorageProvider) => {
        if (!mediaType || !tmdbId) return
        try {
          const { getById, upsert } = await import("@/lib/store")
          const existing = await getById(mediaType, tmdbId)
          if (existing) {
            const needsUpdate = existing.imgbbUrl !== url || (topLight !== undefined && existing.topLight !== topLight)
            if (needsUpdate) {
              const updated = { ...existing, imgbbUrl: url }
              if (topLight !== undefined) updated.topLight = topLight
              await upsert(updated)
              log.info(`Attached ${provider} URL to mapping in store`, { mediaType, tmdbId, url, topLight })
            }
          }
        } catch (err) {
          log.warn(`Failed to update mapping imgbbUrl with ${provider} URL in store`, { err })
        }
      }

      // Try providers in priority order until one accepts the upload;
      // a rate-limited/cooldown provider returns null and the next
      // provider takes over instead of the poster staying unstored.
      const task = (async () => {
        for (const provider of providers) {
          try {
            if (provider === "imagekit") {
              const ext = format === "jpeg" ? "jpg" : format
              const res = await uploadToImageKit(payload.buffer, `${hashKey(cacheKey)}.${ext}`)
              if (res?.url) {
                await setImageKitCachedUrlAsync(cacheKey, res.url, ttl)
                await attachToMapping(res.url, provider)
                return
              }
            } else if (provider === "cloudinary") {
              const publicId = mediaType && tmdbId
                ? buildCloudinaryPublicId(mediaType, tmdbId)
                : `spatialposters/dynamic/${hashKey(cacheKey)}`
              const res = await uploadToCloudinary(payload.buffer, publicId, { overwrite: true, invalidate: true })
              if (res?.secure_url) {
                await setCloudinaryCachedUrlAsync(cacheKey, res.secure_url, ttl)
                await setImgBBCachedUrlAsync(cacheKey, res.secure_url, ttl)
                await attachToMapping(res.secure_url, provider)
                return
              }
            } else {
              const res = await uploadToImgBB(payload.buffer, hashKey(cacheKey))
              if (res?.displayUrl) {
                await setImgBBCachedUrlAsync(cacheKey, res.displayUrl, ttl)
                await attachToMapping(res.displayUrl, provider)
                return
              }
            }
          } catch (err) {
            log.warn(`Async ${provider} poster upload failed`, { cacheKey, err })
          }
        }
      })()

      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { after } = require("next/server")
        if (typeof after === "function") {
          after(() => task)
        }
      } catch {
        void task
      }
    }
  }

  if (!skipExternal && isR2Configured()) {
    const r2Key = makeR2ObjectKey(cacheKey, format)
    const contentType = FORMAT_MIME_TYPES[format] || "image/jpeg"
    const task = putR2Poster(r2Key, payload.buffer, contentType, { etag: payload.etag }).catch((err) => {
      log.warn("Async R2 poster cache write failed", { r2Key, err })
    })

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { after } = require("next/server")
      if (typeof after === "function") {
        after(() => task)
      }
    } catch {
      // Ignore
    }
  }
}

export function invalidateCachedPoster(cacheKey: string, format: PosterImageFormat = "jpeg"): void {
  if (isR2Configured()) {
    const r2Key = makeR2ObjectKey(cacheKey, format)
    deleteR2Poster(r2Key).catch((err) => {
      log.warn("Async R2 poster deletion failed", { r2Key, err })
    })
  }
}

// ---------------------------------------------------------------------------
// Negative cache (F3): un errore 500/503 recente evita di ri-rendere la stessa
// cache key per il TTL, altrimenti ogni retry ricolpisce upstream e slot con la
// pipeline completa. TTL breve: si svuota da sola, senza invalidation esplicita.
// ---------------------------------------------------------------------------

export type PosterErrorStatus = 500 | 503 | 404

export interface PosterErrorRecord {
  readonly status: PosterErrorStatus
}

const NEGATIVE_TTL_MS = (() => {
  const raw = envWithFallback("NEGATIVE_CACHE_TTL_MS")
  const n = raw ? parseInt(raw, 10) : 5000
  return Number.isFinite(n) && n >= 1000 && n <= 60000 ? n : 5000
})()

let negativeWrites = 0
let negativeHits = 0

export function writePosterError(cacheKey: string, status: PosterErrorStatus): void {
  negativeWrites++
  cacheSet(`${cacheKey}:err`, { status } satisfies PosterErrorRecord, ["poster-error"], NEGATIVE_TTL_MS)
}

export function readPosterError(cacheKey: string): PosterErrorRecord | null {
  const rec = cacheGet<PosterErrorRecord>(`${cacheKey}:err`)
  if (rec) negativeHits++
  return rec
}

/** Contatori della negative cache per /status. */
export function posterErrorStats(): { readonly writes: number; readonly hits: number } {
  return { writes: negativeWrites, hits: negativeHits }
}

export function getPendingPoster(cacheKey: string): Promise<PosterCachePayload | null> | null {
  return inflight.get(cacheKey) ?? null
}

export function beginPosterRender(cacheKey: string): (payload: PosterCachePayload | null) => void {
  // Race guard: non sovrascrivere un render già in corso. Chi arriva dopo
  // con la stessa cache key ha già atteso getPendingPoster(); se la promise
  // esiste ancora qui, il complete no-op evita di toccare la map dell'altro.
  if (inflight.has(cacheKey)) return () => {}

  let resolveRender: (payload: PosterCachePayload | null) => void = () => {}
  const promise = new Promise<PosterCachePayload | null>((resolve) => {
    resolveRender = resolve
  })
  const timer = setTimeout(() => {
    resolveRender(null)
    if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey)
  }, INFLIGHT_TIMEOUT_MS)
  if (typeof timer.unref === "function") timer.unref()
  inflight.set(cacheKey, promise)
  return (payload) => {
    clearTimeout(timer)
    resolveRender(payload)
    if (inflight.get(cacheKey) === promise) inflight.delete(cacheKey)
  }
}

export function schedulePosterRefresh(req: NextRequest, isPreview: boolean = false): void {
  // Le preview (`preview=1`) non vengono servite alle CDN: rigenerarle in
  // background è inutile. Il refresh serve solo per riscaldare la cache edge.
  if (isPreview) return
  if (process.env.VERCEL) return // Serverless: nessun self-fetch in background
  const internalOrigin = `http://127.0.0.1:${process.env.PORT || "3000"}`
  const searchParams = new URLSearchParams(req.nextUrl.searchParams)
  // Fix M1: non inoltrare api_key in chiaro nell'URL di loopback — la chiave
  // viene passata via header x-api-key (come già fa il warmup dei cataloghi).
  // route.ts:167 rimuove già api_key dal cacheKey per non tenerla in memoria.
  const apiKeyForRefresh = searchParams.get("api_key") || req.headers.get("x-api-key") || undefined
  searchParams.delete("api_key")
  searchParams.delete("x-api-key")
  searchParams.set(POSTER_REFRESH_PARAM, "1")
  const refreshUrl = `${internalOrigin}${req.nextUrl.pathname}?${searchParams.toString()}`
  const key = `${req.nextUrl.pathname}?${searchParams.toString()}`
  // Dedup: non avviare due refresh concorrenti per la stessa URL.
  if (refreshInFlight.has(key)) return
  // Min-interval: evita che un titolo sotto attacco (o una catena di stale hit)
  // generi un self-fetch a ogni richiesta — la cache locale viene comunque
  // rigenerata dalla prima richiesta che arriva con il param di refresh.
  const now = Date.now()
  const last = lastRefreshAt.get(key)
  if (last !== undefined && now - last < MIN_REFRESH_INTERVAL_MS) return
  if (lastRefreshAt.size >= MAX_REFRESH_TRACKED) lastRefreshAt.delete(lastRefreshAt.keys().next().value!)
  lastRefreshAt.set(key, now)
  refreshInFlight.add(key)
  const refreshHeaders: Record<string, string> = {}
  if (apiKeyForRefresh) refreshHeaders["x-api-key"] = apiKeyForRefresh
  void fetch(refreshUrl, {
    headers: Object.keys(refreshHeaders).length > 0 ? refreshHeaders : undefined,
    signal: AbortSignal.timeout(60_000),
  })
    .then(async (res) => {
      // Consuma/cancella il body per evitare memory leak senza allocare buffer enormi
      await res.body?.cancel().catch(() => {})
    })
    .catch((error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error)
      log.warn("Background refresh failed", { error: msg })
    })
    .finally(() => { refreshInFlight.delete(key) })
}

// ---------------------------------------------------------------------------
// Render concurrency limiter (anti-OOM)
// ---------------------------------------------------------------------------
// Un cache-miss tiene in memoria poster originali + logo + backdrop + buffer
// RGBA e i risultati delle composizioni sharp (decine di MB per richiesta).
// Su istanze con heap limitato (Docker: --max-old-space-size=384) un burst di
// miss su titoli diversi può portare a OOM senza backpressure. Questo limiter
// serializza i render costosi: le richieste in eccesso attendono un posto per
// un tempo limitato, poi ricevono 503 invece di accodarsi all'infinito.

const MAX_CONCURRENT_RENDERS = (() => {
  const raw = envWithFallback("MAX_CONCURRENT_RENDERS")
  const n = raw ? parseInt(raw, 10) : 4
  return Number.isFinite(n) && n > 0 && n <= 32 ? n : 4
})()
// Attesa massima di un posto di render prima del 503 (F5). Lettura a module
// level: un cambio env richiede restart, non hot-reload.
// Default 15000: le griglie catalogo (Stremio/AIOMetadata) richiedono ~20 poster
// in parallelo su cache fredda; con 4 slot e 5s molti ricevevano 503 (poster
// mancanti). I waiter non tengono buffer immagini (i fetch avvengono dentro lo
// slot), quindi allungare l'attesa è memory-neutral.
export const RENDER_SLOT_WAIT_MS = (() => {
  const raw = envWithFallback("RENDER_SLOT_WAIT_MS")
  const n = raw ? parseInt(raw, 10) : 15000
  return Number.isFinite(n) && n >= 500 && n <= 60000 ? n : 15000
})()
// Coda bounded (opzionale): con 0 il comportamento è attuale (i waiter oltre i
// posti attendono fino a RENDER_SLOT_WAIT_MS). Con N>0 i waiter oltre N
// ricevono 503 immediato invece di accodarsi: backpressure senza code infinite.
const RENDER_QUEUE_LIMIT = (() => {
  const raw = envWithFallback("RENDER_QUEUE")
  const n = raw ? parseInt(raw, 10) : 0
  return Number.isFinite(n) && n >= 0 && n <= 128 ? n : 0
})()

let activeRenders = 0
let zombieRenders = 0
const renderWaiters: Array<() => void> = []

function pumpWaiters(): void {
  while (renderWaiters.length > 0 && activeRenders + zombieRenders < MAX_CONCURRENT_RENDERS) {
    const next = renderWaiters.shift()
    if (next) next()
  }
}

function releaseRenderSlot(): void {
  activeRenders = Math.max(0, activeRenders - 1)
  pumpWaiters()
}

/** Notifica al limiter che un render è stato abbandonato dalla deadline ma continua in background */
export function recordZombieRenderStart(): () => void {
  zombieRenders++
  return () => {
    zombieRenders = Math.max(0, zombieRenders - 1)
    pumpWaiters()
  }
}

/** Acquisisce un posto di render. Risolve con la release function, o null se il timeout scade. */
export async function acquirePosterRenderSlot(): Promise<(() => void) | null> {
  if (activeRenders + zombieRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders++
    return releaseRenderSlot
  }
  if (RENDER_QUEUE_LIMIT > 0 && renderWaiters.length >= RENDER_QUEUE_LIMIT) {
    return null
  }
  return new Promise<(() => void) | null>((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      const i = renderWaiters.indexOf(handoff)
      if (i >= 0) renderWaiters.splice(i, 1)
      resolve(null)
    }, RENDER_SLOT_WAIT_MS)
    const handoff = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      activeRenders++
      resolve(releaseRenderSlot)
    }
    renderWaiters.push(handoff)
  })
}

/** Solo per i test: svuota lo stato del limiter. */
export function __resetPosterRenderLimiter(): void {
  activeRenders = 0
  zombieRenders = 0
  renderWaiters.length = 0
}

// ---------------------------------------------------------------------------
// Poster metrics & telemetry
// ---------------------------------------------------------------------------

interface PosterStats {
  requests: number
  hits: number
  renders: number
  errors: number
  formats: {
    jpeg: number
    webp: number
    avif: number
  }
}

const posterMetrics: PosterStats = {
  requests: 0,
  hits: 0,
  renders: 0,
  errors: 0,
  formats: {
    jpeg: 0,
    webp: 0,
    avif: 0,
  },
}

export function recordPosterRequest(hit: boolean, format: PosterImageFormat = "jpeg"): void {
  posterMetrics.requests++
  if (hit) {
    posterMetrics.hits++
  } else {
    posterMetrics.renders++
  }
  posterMetrics.formats[format] = (posterMetrics.formats[format] || 0) + 1
}

export function recordPosterError(): void {
  posterMetrics.requests++
  posterMetrics.errors++
}

export function getPosterStats() {
  const hitRate = posterMetrics.requests > 0
    ? Math.round((posterMetrics.hits / posterMetrics.requests) * 1000) / 10
    : 0
  return {
    requests: posterMetrics.requests,
    hits: posterMetrics.hits,
    renders: posterMetrics.renders,
    errors: posterMetrics.errors,
    hitRate: `${hitRate}%`,
    hitRateNum: hitRate,
    formats: { ...posterMetrics.formats },
    activeRenders,
    queuedRenders: renderWaiters.length,
    maxConcurrent: MAX_CONCURRENT_RENDERS,
  }
}
