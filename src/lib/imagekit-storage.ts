import { envWithFallback } from "@/lib/env-compat"
import { createLogger } from "@/lib/logger"
import { cacheGet, cacheSet } from "@/lib/cache"
import { hashKey } from "@/lib/poster-render-helpers"

const log = createLogger("imagekit-storage")

// ImageKit external poster storage (Forever Free: no card, 3GB storage,
// 20GB/mo bandwidth, upload API not rate-limited). Server-side upload
// authenticates with HTTP Basic auth: private key as username, empty
// password, POST multipart to upload.imagekit.io/api/v1/files/upload.
// Inactive until IMAGEKIT_PRIVATE_KEY + IMAGEKIT_URL_ENDPOINT are set.

export interface ImageKitConfig {
  readonly privateKey: string
  readonly publicKey: string | null
  readonly urlEndpoint: string
}

export function getImageKitConfig(): ImageKitConfig | null {
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY || envWithFallback("IMAGEKIT_PRIVATE_KEY")
  const urlEndpoint = process.env.IMAGEKIT_URL_ENDPOINT || envWithFallback("IMAGEKIT_URL_ENDPOINT")
  if (!privateKey?.trim() || !urlEndpoint?.trim()) return null
  const publicKey = process.env.IMAGEKIT_PUBLIC_KEY || envWithFallback("IMAGEKIT_PUBLIC_KEY")
  return {
    privateKey: privateKey.trim(),
    publicKey: publicKey?.trim() || null,
    urlEndpoint: urlEndpoint.trim().replace(/\/+$/, ""),
  }
}

export function isImageKitConfigured(): boolean {
  return getImageKitConfig() !== null
}

const useKv = !!process.env.KV_REST_API_URL && !!process.env.KV_REST_API_TOKEN
const urlRegistryMap = new Map<string, string>()

export function getImageKitCachedUrl(cacheKey: string): string | null {
  const storeKey = `imagekit:url:${hashKey(cacheKey)}`
  const memoryUrl = urlRegistryMap.get(storeKey)
  if (memoryUrl) return memoryUrl
  const cached = cacheGet<string>(storeKey)
  if (cached) {
    urlRegistryMap.set(storeKey, cached)
    return cached
  }
  return null
}

export async function getImageKitCachedUrlAsync(cacheKey: string): Promise<string | null> {
  const memoryUrl = getImageKitCachedUrl(cacheKey)
  if (memoryUrl) return memoryUrl
  if (useKv) {
    try {
      const storeKey = `imagekit:url:${hashKey(cacheKey)}`
      const { kv } = await import("@vercel/kv")
      const raw = await kv.get<string>(storeKey)
      if (typeof raw === "string" && raw) {
        urlRegistryMap.set(storeKey, raw)
        cacheSet(storeKey, raw, ["imagekit"], 30 * 24 * 60 * 60 * 1000)
        return raw
      }
    } catch (e) {
      log.warn("KV imagekitUrl read failed", { error: e instanceof Error ? e.message : String(e) })
    }
  }
  return null
}

export async function setImageKitCachedUrlAsync(cacheKey: string, url: string, ttlMs?: number): Promise<void> {
  const storeKey = `imagekit:url:${hashKey(cacheKey)}`
  urlRegistryMap.set(storeKey, url)
  const effectiveTtlMs = ttlMs ?? 30 * 24 * 60 * 60 * 1000
  cacheSet(storeKey, url, ["imagekit"], effectiveTtlMs)
  if (useKv) {
    try {
      const { kv } = await import("@vercel/kv")
      const ttlSec = Math.max(60, Math.round(effectiveTtlMs / 1000))
      await kv.set(storeKey, url, { ex: ttlSec })
    } catch (e) {
      log.warn("KV imagekitUrl write failed", { error: e instanceof Error ? e.message : String(e) })
    }
  }
}

// ---------------------------------------------------------------------------
// Upload health / backoff. ImageKit's upload API is not rate-limited, so
// pacing is light (burst smoothing only). A 429 (plan/bandwidth limits)
// still enters a KV-shared cooldown so instances stop hammering and the
// caller can fall back to the next provider; poster serving is unaffected.
// ---------------------------------------------------------------------------

export interface ImageKitUploadStatus {
  readonly configured: boolean
  readonly urlEndpoint: string | null
  readonly lastSuccessAt: string | null
  readonly lastErrorAt: string | null
  readonly lastError: string | null
  readonly cooldownUntil: string | null
  readonly rateLimited: boolean
}

interface ImageKitUploadState {
  lastSuccessAt: number | null
  lastErrorAt: number | null
  lastError: string | null
  cooldownUntil: number | null
  rateLimitStreak: number
}

const UPLOAD_STATE_KEY = "imagekit:upload-state"
const RATE_LIMIT_BASE_COOLDOWN_MS = 15 * 60 * 1000
const RATE_LIMIT_MAX_COOLDOWN_MS = 6 * 60 * 60 * 1000
const TRANSIENT_ERROR_COOLDOWN_MS = 5 * 60 * 1000
const UPLOAD_MIN_GAP_MS = 200
const UPLOAD_QUEUE_MAX = 48

let uploadState: ImageKitUploadState = {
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

async function loadUploadState(force = false): Promise<ImageKitUploadState> {
  if (!useKv) return uploadState
  if (!force && Date.now() - uploadStateLoadedAt < 30_000) return uploadState
  try {
    const { kv } = await import("@vercel/kv")
    const raw = await kv.get<ImageKitUploadState>(UPLOAD_STATE_KEY)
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

export async function getImageKitUploadStatus(): Promise<ImageKitUploadStatus> {
  const state = await loadUploadState()
  const config = getImageKitConfig()
  const now = Date.now()
  return {
    configured: config !== null,
    urlEndpoint: config?.urlEndpoint ?? null,
    lastSuccessAt: state.lastSuccessAt ? new Date(state.lastSuccessAt).toISOString() : null,
    lastErrorAt: state.lastErrorAt ? new Date(state.lastErrorAt).toISOString() : null,
    lastError: state.lastError,
    cooldownUntil: state.cooldownUntil ? new Date(state.cooldownUntil).toISOString() : null,
    rateLimited: !!state.cooldownUntil && state.cooldownUntil > now,
  }
}

/** Test hook: reset in-memory upload state. */
export function __resetImageKitUploadStateForTests(): void {
  uploadState = { lastSuccessAt: null, lastErrorAt: null, lastError: null, cooldownUntil: null, rateLimitStreak: 0 }
  uploadStateLoadedAt = 0
  uploadChain = Promise.resolve()
  uploadQueueDepth = 0
  lastUploadStartAt = 0
}

export interface ImageKitUploadResult {
  readonly url: string
  readonly fileId?: string
  readonly filePath?: string
  readonly name?: string
}

export async function uploadToImageKit(
  buffer: Buffer,
  name?: string
): Promise<ImageKitUploadResult | null> {
  const config = getImageKitConfig()
  if (!config) return null

  const state = await loadUploadState()
  if (state.cooldownUntil && state.cooldownUntil > Date.now()) {
    log.debug("ImageKit upload skipped: cooldown active", {
      cooldownUntil: new Date(state.cooldownUntil).toISOString(),
    })
    return null
  }
  if (uploadQueueDepth >= UPLOAD_QUEUE_MAX) {
    log.debug("ImageKit upload skipped: pacing queue full", { depth: uploadQueueDepth })
    return null
  }

  uploadQueueDepth++
  const task = uploadChain.then(async () => {
    const wait = lastUploadStartAt + UPLOAD_MIN_GAP_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastUploadStartAt = Date.now()
    return attemptImageKitUpload(buffer, name, config)
  })
  uploadChain = task.catch(() => null)
  try {
    return await task
  } finally {
    uploadQueueDepth--
  }
}

async function attemptImageKitUpload(
  buffer: Buffer,
  name: string | undefined,
  config: ImageKitConfig,
  isRetry = false
): Promise<ImageKitUploadResult | null> {
  if (uploadState.cooldownUntil && uploadState.cooldownUntil > Date.now()) {
    return null
  }
  try {
    const fileName = name && /\.[a-z0-9]+$/i.test(name) ? name : `${name || "poster"}.jpg`
    const form = new FormData()
    form.append("file", new Blob([new Uint8Array(buffer)]), fileName)
    form.append("fileName", fileName)
    // Deterministic name per cache key + overwrite: a re-render replaces
    // the same file instead of piling duplicates into the 3GB free quota.
    form.append("folder", "/spatialposters")
    form.append("useUniqueFileName", "false")
    form.append("overwriteFile", "true")
    form.append("isPrivateFile", "false")

    const res = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.privateKey}:`).toString("base64")}`,
        Accept: "application/json",
      },
      body: form,
      signal: AbortSignal.timeout(15000),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => "")
      log.error("ImageKit upload failed with non-200 status", { status: res.status, error: errText })
      if (res.status === 429 || /rate limit/i.test(errText)) {
        uploadState.rateLimitStreak++
        const cooldown = Math.min(
          RATE_LIMIT_BASE_COOLDOWN_MS * 2 ** (uploadState.rateLimitStreak - 1),
          RATE_LIMIT_MAX_COOLDOWN_MS
        )
        uploadState.cooldownUntil = Date.now() + cooldown
        uploadState.lastErrorAt = Date.now()
        uploadState.lastError = "Rate limit reached"
        log.warn("ImageKit rate limit: entering upload cooldown", {
          cooldownMinutes: Math.round(cooldown / 60000),
          streak: uploadState.rateLimitStreak,
        })
        await saveUploadState()
        return null
      }
      if (res.status >= 500 && !isRetry) {
        await new Promise((r) => setTimeout(r, 1000))
        return attemptImageKitUpload(buffer, name, config, true)
      }
      uploadState.lastErrorAt = Date.now()
      uploadState.lastError = `HTTP ${res.status}`
      uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
      await saveUploadState()
      return null
    }

    const json = await res.json()
    if (!json?.url) {
      log.error("ImageKit response missing url field", { json })
      uploadState.lastErrorAt = Date.now()
      uploadState.lastError = "Malformed ImageKit response"
      uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
      await saveUploadState()
      return null
    }

    const result: ImageKitUploadResult = {
      url: json.url,
      fileId: json.fileId,
      filePath: json.filePath,
      name: json.name,
    }
    uploadState.lastSuccessAt = Date.now()
    uploadState.lastError = null
    uploadState.cooldownUntil = null
    uploadState.rateLimitStreak = 0
    await saveUploadState()

    log.info("Poster successfully uploaded to ImageKit", { url: result.url, sizeBytes: buffer.length })
    return result
  } catch (err) {
    log.error("Error uploading image to ImageKit", { err: err instanceof Error ? err.message : String(err) })
    if (!isRetry) {
      await new Promise((r) => setTimeout(r, 1000))
      return attemptImageKitUpload(buffer, name, config, true)
    }
    uploadState.lastErrorAt = Date.now()
    uploadState.lastError = err instanceof Error ? err.message : String(err)
    uploadState.cooldownUntil = Date.now() + TRANSIENT_ERROR_COOLDOWN_MS
    await saveUploadState()
    return null
  }
}
