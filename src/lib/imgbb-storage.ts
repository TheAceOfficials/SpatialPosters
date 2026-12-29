import { envWithFallback } from "@/lib/env-compat"
import { createLogger } from "@/lib/logger"
import { cacheGet, cacheSet } from "@/lib/cache"
import { hashKey } from "@/lib/poster-render-helpers"

const log = createLogger("imgbb-storage")

function getImgBBApiKey(): string | undefined {
  return process.env.IMGBB_API_KEY || envWithFallback("IMGBB_API_KEY")
}

export function isImgBBConfigured(): boolean {
  const key = getImgBBApiKey()
  return typeof key === "string" && key.trim().length > 0
}

const useKv = !!process.env.KV_REST_API_URL && !!process.env.KV_REST_API_TOKEN
const urlRegistryMap = new Map<string, string>()

export function getImgBBCachedUrl(cacheKey: string): string | null {
  const storeKey = `imgbb:url:${hashKey(cacheKey)}`
  const memoryUrl = urlRegistryMap.get(storeKey)
  if (memoryUrl) return memoryUrl

  const cached = cacheGet<string>(storeKey)
  if (cached) {
    urlRegistryMap.set(storeKey, cached)
    return cached
  }
  return null
}

export async function getImgBBCachedUrlAsync(cacheKey: string): Promise<string | null> {
  const memoryUrl = getImgBBCachedUrl(cacheKey)
  if (memoryUrl) return memoryUrl

  if (useKv) {
    try {
      const storeKey = `imgbb:url:${hashKey(cacheKey)}`
      const { kv } = await import("@vercel/kv")
      const raw = await kv.get<string>(storeKey)
      if (typeof raw === "string" && raw) {
        urlRegistryMap.set(storeKey, raw)
        cacheSet(storeKey, raw, ["imgbb"], 30 * 24 * 60 * 60 * 1000)
        return raw
      }
    } catch (e) {
      log.warn("KV imgbbUrl read failed", { error: e instanceof Error ? e.message : String(e) })
    }
  }

  return null
}

export function setImgBBCachedUrl(cacheKey: string, url: string, ttlMs?: number): void {
  void setImgBBCachedUrlAsync(cacheKey, url, ttlMs)
}

export async function setImgBBCachedUrlAsync(cacheKey: string, url: string, ttlMs?: number): Promise<void> {
  const storeKey = `imgbb:url:${hashKey(cacheKey)}`
  urlRegistryMap.set(storeKey, url)
  const defaultTtlMs = 30 * 24 * 60 * 60 * 1000 // 30 days
  const effectiveTtlMs = ttlMs ?? defaultTtlMs
  cacheSet(storeKey, url, ["imgbb"], effectiveTtlMs)

  if (useKv) {
    try {
      const { kv } = await import("@vercel/kv")
      const ttlSec = Math.max(60, Math.round(effectiveTtlMs / 1000))
      await kv.set(storeKey, url, { ex: ttlSec })
    } catch (e) {
      log.warn("KV imgbbUrl write failed", { error: e instanceof Error ? e.message : String(e) })
    }
  }
}

// ---------------------------------------------------------------------------
// Upload health / rate-limit backoff.
// ImgBB free API enforces an unpublished upload rate limit (HTTP 400,
// code 100, "Rate limit reached."). Bursts (catalog loads after a
// render-version bump re-render hundreds of posters at once) trip it, and
// without backoff every subsequent poster request retries the upload,
// keeps the limit saturated, and re-renders on the next origin miss.
// State is shared via KV so all instances honour one cooldown; memory
// copy covers KV-less deployments. Cooldown doubles per consecutive
// rate-limit (30m -> 6h cap) and resets on the next success.
// ---------------------------------------------------------------------------

export interface ImgBBUploadStatus {
  readonly configured: boolean
  readonly lastSuccessAt: string | null
  readonly lastErrorAt: string | null
  readonly lastError: string | null
  readonly cooldownUntil: string | null
  readonly rateLimited: boolean
}

interface ImgBBUploadState {
  lastSuccessAt: number | null
  lastErrorAt: number | null
  lastError: string | null
  cooldownUntil: number | null
  rateLimitStreak: number
}

const UPLOAD_STATE_KEY = "imgbb:upload-state"
const RATE_LIMIT_BASE_COOLDOWN_MS = 30 * 60 * 1000
const RATE_LIMIT_MAX_COOLDOWN_MS = 6 * 60 * 60 * 1000
const TRANSIENT_ERROR_COOLDOWN_MS = 5 * 60 * 1000
// Pace upload starts per instance so a catalog burst does not fire
// hundreds of simultaneous uploads at ImgBB.
const UPLOAD_MIN_GAP_MS = 1100
const UPLOAD_QUEUE_MAX = 24

let uploadState: ImgBBUploadState = {
  lastSuccessAt: null,
  lastErrorAt: null,
  lastError: null,
  cooldownUntil: null,
  rateLimitStreak: 0,
}
let uploadStateLoadedAt = 0
let uploadChain: Promise<unknown> = Promise.resolve()
let uploadQueueDepth = 0
let lastUploadStartAt = 0

async function loadUploadState(force = false): Promise<ImgBBUploadState> {
  if (!useKv) return uploadState
  if (!force && Date.now() - uploadStateLoadedAt < 30_000) return uploadState
  try {
    const { kv } = await import("@vercel/kv")
    const raw = await kv.get<ImgBBUploadState>(UPLOAD_STATE_KEY)
    if (raw && typeof raw === "object") {
      uploadState = { ...uploadState, ...raw }
    }
    uploadStateLoadedAt = Date.now()
  } catch {
    // KV read failure: fall back to memory state.
  }
  return uploadState
}

async function saveUploadState(): Promise<void> {
  uploadStateLoadedAt = Date.now()
  if (!useKv) return
  try {
    const { kv } = await import("@vercel/kv")
    await kv.set(UPLOAD_STATE_KEY, uploadState, { ex: 7 * 24 * 60 * 60 })
  } catch {
    // Memory state still protects this instance.
  }
}

export async function getImgBBUploadStatus(): Promise<ImgBBUploadStatus> {
  const state = await loadUploadState()
  const now = Date.now()
  return {
    configured: isImgBBConfigured(),
    lastSuccessAt: state.lastSuccessAt ? new Date(state.lastSuccessAt).toISOString() : null,
    lastErrorAt: state.lastErrorAt ? new Date(state.lastErrorAt).toISOString() : null,
    lastError: state.lastError,
    cooldownUntil: state.cooldownUntil ? new Date(state.cooldownUntil).toISOString() : null,
    rateLimited: !!state.cooldownUntil && state.cooldownUntil > now,
  }
}

/** Test hook: reset in-memory upload state. */
export function __resetImgBBUploadStateForTests(): void {
  uploadState = { lastSuccessAt: null, lastErrorAt: null, lastError: null, cooldownUntil: null, rateLimitStreak: 0 }
  uploadStateLoadedAt = 0
  uploadChain = Promise.resolve()
  uploadQueueDepth = 0
  lastUploadStartAt = 0
}

function isRateLimitError(status: number, body: string): boolean {
  return /rate limit/i.test(body) || (status === 400 && /"code"\s*:\s*100/.test(body))
}

export interface ImgBBUploadResult {
  readonly url: string
  readonly displayUrl: string
  readonly deleteUrl?: string
}

export async function uploadToImgBB(
  buffer: Buffer,
  name?: string
): Promise<ImgBBUploadResult | null> {
  const apiKey = getImgBBApiKey()
  if (!apiKey) return null

  const state = await loadUploadState()
  if (state.cooldownUntil && state.cooldownUntil > Date.now()) {
    log.debug("ImgBB upload skipped: rate-limit cooldown active", {
      cooldownUntil: new Date(state.cooldownUntil).toISOString(),
    })
    return null
  }
  if (uploadQueueDepth >= UPLOAD_QUEUE_MAX) {
    // Burst overflow: poster is still served + CDN-cached; a later
    // origin request will retry the upload. Dropping beats tripping
    // the ImgBB rate limit for everything.
    log.debug("ImgBB upload skipped: pacing queue full", { depth: uploadQueueDepth })
    return null
  }

  uploadQueueDepth++
  const task = uploadChain.then(async () => {
    const wait = lastUploadStartAt + UPLOAD_MIN_GAP_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastUploadStartAt = Date.now()
    return attemptImgBBUpload(buffer, name, apiKey)
  })
  uploadChain = task.catch(() => null)
  try {
    return await task
  } finally {
    uploadQueueDepth--
  }
}

async function attemptImgBBUpload(
  buffer: Buffer,
  name: string | undefined,
  apiKey: string,
  isRetry = false
): Promise<ImgBBUploadResult | null> {
  // Re-check cooldown at execution time: a queued upload must not fire
  // after another upload just tripped the rate limit.
  if (uploadState.cooldownUntil && uploadState.cooldownUntil > Date.now()) {
    return null
  }
  try {
    const base64Data = buffer.toString("base64")
    const formData = new URLSearchParams()
    formData.append("image", base64Data)
    if (name) {
      formData.append("name", name)
    }

    const endpoint = `https://api.imgbb.com/1/upload?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => "")
      log.error("ImgBB upload failed with non-200 status", { status: res.status, error: errText })
      if (isRateLimitError(res.status, errText)) {
        uploadState.rateLimitStreak++
        const cooldown = Math.min(
          RATE_LIMIT_BASE_COOLDOWN_MS * 2 ** (uploadState.rateLimitStreak - 1),
          RATE_LIMIT_MAX_COOLDOWN_MS
        )
        uploadState.cooldownUntil = Date.now() + cooldown
        uploadState.lastErrorAt = Date.now()
        uploadState.lastError = "Rate limit reached"
        log.warn("ImgBB rate limit: entering upload cooldown", {
          cooldownMinutes: Math.round(cooldown / 60000),
          streak: uploadState.rateLimitStreak,
        })
        await saveUploadState()
        return null
      }
      if (res.status >= 500 && !isRetry) {
        await new Promise((r) => setTimeout(r, 1000))
        return attemptImgBBUpload(buffer, name, apiKey, true)
      }
      uploadState.lastErrorAt = Date.now()
      uploadState.lastError = `HTTP ${res.status}`
      uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
      await saveUploadState()
      return null
    }

    const json = await res.json()
    if (!json?.success || !json?.data?.url) {
      log.error("ImgBB response missing success/url field", { json })
      uploadState.lastErrorAt = Date.now()
      uploadState.lastError = "Malformed ImgBB response"
      uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
      await saveUploadState()
      return null
    }

    const result: ImgBBUploadResult = {
      url: json.data.url,
      displayUrl: json.data.display_url || json.data.url,
      deleteUrl: json.data.delete_url,
    }

    uploadState.lastSuccessAt = Date.now()
    uploadState.lastError = null
    uploadState.cooldownUntil = null
    uploadState.rateLimitStreak = 0
    await saveUploadState()

    log.info("Poster successfully uploaded to ImgBB", { url: result.displayUrl, sizeBytes: buffer.length })
    return result
  } catch (err) {
    log.error("Error uploading image to ImgBB", { err: err instanceof Error ? err.message : String(err) })
    if (!isRetry) {
      await new Promise((r) => setTimeout(r, 1000))
      return attemptImgBBUpload(buffer, name, apiKey, true)
    }
    uploadState.lastErrorAt = Date.now()
    uploadState.lastError = err instanceof Error ? err.message : String(err)
    uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
    await saveUploadState()
    return null
  }
}
