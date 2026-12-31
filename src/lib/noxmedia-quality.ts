import crypto from "node:crypto"
import fs from "node:fs/promises"
import { existsSync } from "node:fs"
import path from "node:path"
import { z } from "zod"
import { DATA_DIR } from "@/lib/data-dir"
import { createLogger } from "@/lib/logger"

/**
 * NoxMedia quality sync (Phase 1).
 *
 * Direction is push-only: NoxMedia (on the user's LAN) sends the best
 * resolution/format per title to SpatialPosters over HTTPS. SpatialPosters
 * never fetches a user-supplied URL (no SSRF surface) and the editor's
 * "Detect" is a single store read, so it works while NoxMedia is off.
 *
 * Only tmdbId/type/imdbId + resolution/format/fileCount are stored. The
 * pairing code is stored as a salted scrypt hash and the sync token only as
 * a SHA-256 hash; neither secret is ever returned after it is issued.
 */

const log = createLogger("noxmedia-quality")

export const NOXMEDIA_RESOLUTIONS = ["4K", "1440p", "1080p", "720p", "SD"] as const
export const NOXMEDIA_FORMATS = [
  "DV+HDR10+",
  "DV+HDR10",
  "DV+HDR",
  "DV",
  "HDR10+",
  "HDR",
  "SDR",
] as const

export type NoxMediaResolution = (typeof NOXMEDIA_RESOLUTIONS)[number]
export type NoxMediaFormat = (typeof NOXMEDIA_FORMATS)[number]
export type NoxMediaMediaType = "movie" | "tv"

export interface NoxMediaTitleQuality {
  /** Absent for IMDb-only library titles (NoxMedia sends those without a TMDB id). */
  tmdbId?: number
  type: NoxMediaMediaType
  imdbId?: string
  resolution: NoxMediaResolution
  format: NoxMediaFormat
  fileCount: number
}

export const PAIRING_CODE_TTL_MS = 10 * 60 * 1000
export const PAIRING_MAX_FAILED_ATTEMPTS = 10
export const SYNC_MAX_TITLES = 5000
/** 5000 titles of ~120 bytes each, with headroom. Enforced while streaming. */
export const SYNC_MAX_BODY_BYTES = 1_000_000
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000

// Unknown fields are stripped by zod's default object behaviour, so anything
// NoxMedia (or an attacker with a token) adds beyond this schema is dropped
// and never persisted.
//
// The schema is deliberately tolerant about the shapes NoxMedia really
// sends: IMDb-only titles arrive without a tmdbId, ids may be malformed in
// a scraped library, and enum casing can drift. One bad title must never
// reject the whole library sync (that is exactly how the first real sync
// failed), so parseSyncPayload validates per title and skips bad entries.
const IMDB_ID_RE = /^tt\d{7,10}$/

function normalizeResolution(value: unknown): unknown {
  if (typeof value !== "string") return value
  const v = value.trim().toLowerCase()
  if (v === "4k" || v === "2160p" || v === "uhd") return "4K"
  if (v === "1440p" || v === "2k" || v === "qhd") return "1440p"
  if (v === "1080p" || v === "fhd") return "1080p"
  if (v === "720p" || v === "hd") return "720p"
  if (v === "sd" || v === "480p" || v === "576p" || v === "540p" || v === "360p") return "SD"
  return value
}

function normalizeFormat(value: unknown): unknown {
  if (typeof value !== "string") return value
  const v = value.trim().toUpperCase().replace(/[\s_]+/g, "")
  const known: Record<string, NoxMediaFormat> = {
    "DV+HDR10+": "DV+HDR10+",
    "DV+HDR10": "DV+HDR10",
    "DV+HDR": "DV+HDR",
    DV: "DV",
    DOLBYVISION: "DV",
    "HDR10+": "HDR10+",
    HDR10: "HDR",
    HDR: "HDR",
    SDR: "SDR",
  }
  return known[v] ?? value
}

function normalizeType(value: unknown): unknown {
  if (typeof value !== "string") return value
  const v = value.trim().toLowerCase()
  if (v === "movie" || v === "film") return "movie"
  if (v === "tv" || v === "series" || v === "anime" || v === "show") return "tv"
  return value
}

/** Keep only well-formed IMDb ids; a malformed one is dropped, not fatal. */
function normalizeImdbId(value: unknown): unknown {
  if (typeof value !== "string") return undefined
  const v = value.trim().toLowerCase()
  return IMDB_ID_RE.test(v) ? v : undefined
}

export const noxMediaTitleSchema = z
  .object({
    tmdbId: z
      .number()
      .int()
      .positive()
      .max(100_000_000)
      .nullable()
      .optional()
      .transform((v) => v ?? undefined),
    type: z.preprocess(normalizeType, z.enum(["movie", "tv"])),
    imdbId: z.preprocess(normalizeImdbId, z.string().regex(IMDB_ID_RE).optional()),
    resolution: z.preprocess(normalizeResolution, z.enum(NOXMEDIA_RESOLUTIONS)),
    format: z.preprocess(normalizeFormat, z.enum(NOXMEDIA_FORMATS)),
    fileCount: z.number().int().min(1).max(100_000).optional().default(1),
  })
  .refine((t) => t.tmdbId !== undefined || t.imdbId !== undefined, {
    message: "title needs a tmdbId or a valid imdbId",
    path: ["tmdbId"],
  })

export const noxMediaSyncSchema = z.object({
  titles: z.array(noxMediaTitleSchema).max(SYNC_MAX_TITLES),
})

export interface ParsedSyncPayload {
  titles: NoxMediaTitleQuality[]
  /** Entries dropped because they failed validation. */
  skipped: number
  /** Safe, field-level reason for the first skipped entry (no payload values). */
  firstError: string | null
}

/**
 * Validate a sync body title by title. Structural problems (no titles
 * array, over the count cap) still fail the whole request; individual bad
 * titles are skipped and counted so one scraped oddity cannot block the
 * rest of the library.
 */
export function parseSyncPayload(
  body: unknown,
): { ok: true; parsed: ParsedSyncPayload } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || !Array.isArray((body as { titles?: unknown }).titles)) {
    return { ok: false, error: "titles: expected an array of titles" }
  }
  const raw = (body as { titles: unknown[] }).titles
  if (raw.length > SYNC_MAX_TITLES) {
    return { ok: false, error: `titles: more than ${SYNC_MAX_TITLES} titles` }
  }
  const titles: NoxMediaTitleQuality[] = []
  let skipped = 0
  let firstError: string | null = null
  for (let i = 0; i < raw.length; i++) {
    const result = noxMediaTitleSchema.safeParse(raw[i])
    if (result.success) {
      titles.push(result.data)
    } else {
      skipped++
      if (!firstError) {
        const issue = result.error.issues[0]
        const field = issue?.path?.join(".") || "title"
        firstError = `titles[${i}].${field}: ${issue?.message ?? "invalid"}`
      }
    }
  }
  return { ok: true, parsed: { titles, skipped, firstError } }
}

export const noxMediaPairSchema = z.object({
  code: z.string().min(1).max(32),
})

/**
 * Map synced enums onto the existing badge values used by the editor
 * (manualQuality / badgeFormat). SD and SDR have no badge, so they map to
 * "" (None) instead of guessing. There is no HDR10+-only badge yet, so
 * HDR10+ maps to the existing HDR badge.
 */
export function mapResolutionToBadge(resolution: NoxMediaResolution): string {
  switch (resolution) {
    case "4K":
      return "4k-black"
    case "1440p":
      return "1440p-black"
    case "1080p":
      return "1080p-black"
    case "720p":
      return "720p-black"
    case "SD":
      return ""
  }
}

export function mapFormatToBadge(format: NoxMediaFormat): string {
  switch (format) {
    case "DV+HDR10+":
      return "dolby-vision-hdr10-plus-black"
    case "DV+HDR10":
      return "dolby-vision-hdr10-black"
    case "DV+HDR":
      return "dolby-vision-hdr-black"
    case "DV":
      return "dolby-vision-black"
    case "HDR10+":
    case "HDR":
      return "HDR"
    case "SDR":
      return ""
  }
}

interface PairingState {
  /** `${salt}:${scryptHash}` of the normalized code digits. */
  codeHash: string
  expiresAt: number
  failedAttempts: number
}

interface NoxMediaState {
  pairing?: PairingState
  /** SHA-256 hex of the sync token. The token itself is never stored. */
  tokenHash?: string
  connectedAt?: string
  syncedAt?: string | null
  titleCount: number
  /** Keyed `${type}:${tmdbId}`. */
  titles: Record<string, NoxMediaTitleQuality>
  /** imdbId -> `${type}:${tmdbId}` */
  imdbIndex: Record<string, string>
  lastError?: string | null
}

function emptyState(): NoxMediaState {
  return { syncedAt: null, titleCount: 0, titles: {}, imdbIndex: {}, lastError: null }
}

// ---- Persistence: Vercel KV when configured, otherwise a data-dir file
// (same split as pin-auth / store). ----

const useKv = !!process.env.KV_REST_API_URL && !!process.env.KV_REST_API_TOKEN
const KV_KEY = "noxmedia:quality"

function stateFile(): string {
  return path.join(DATA_DIR, "noxmedia-quality.json")
}

async function readState(): Promise<NoxMediaState> {
  if (useKv) {
    const { kv } = await import("@vercel/kv")
    const data = await kv.get<NoxMediaState>(KV_KEY)
    return data ? { ...emptyState(), ...data } : emptyState()
  }
  try {
    const file = stateFile()
    if (!existsSync(file)) return emptyState()
    const raw = await fs.readFile(file, "utf-8")
    return { ...emptyState(), ...(JSON.parse(raw) as NoxMediaState) }
  } catch (err) {
    log.error("Failed to read NoxMedia quality state", { err })
    return emptyState()
  }
}

async function writeState(state: NoxMediaState): Promise<void> {
  if (useKv) {
    const { kv } = await import("@vercel/kv")
    await kv.set(KV_KEY, state)
    return
  }
  await fs.mkdir(DATA_DIR, { recursive: true })
  const file = stateFile()
  const tmp = `${file}.tmp.${process.pid}.${Date.now()}`
  await fs.writeFile(tmp, JSON.stringify(state), "utf-8")
  await fs.rename(tmp, file)
}

// Serialize read-modify-write cycles within this process so a pair/sync/
// disconnect burst cannot lose updates. Cross-instance races on KV remain
// possible but bounded (last writer wins on a full snapshot).
let mutationQueue: Promise<unknown> = Promise.resolve()
function mutate<T>(task: (state: NoxMediaState) => Promise<{ state: NoxMediaState; result: T }>): Promise<T> {
  const run = mutationQueue.then(async () => {
    const state = await readState()
    const { state: next, result } = await task(state)
    await writeState(next)
    return result
  })
  mutationQueue = run.catch(() => {})
  return run
}

// ---- Pairing ----

/** Accept "NX-4839-2716", "4839-2716", "NX48392716" etc.; keep the 8 digits. */
export function normalizePairingCode(input: string): string | null {
  const digits = input.replace(/\D/g, "")
  return digits.length === 8 ? digits : null
}

function hashPairingCode(digits: string): string {
  const salt = crypto.randomBytes(16).toString("hex")
  const derived = crypto.scryptSync(digits, salt, 64).toString("hex")
  return `${salt}:${derived}`
}

function verifyPairingCode(digits: string, stored: string): boolean {
  const [salt, hash] = stored.split(":")
  if (!salt || !hash) return false
  const candidate = crypto.scryptSync(digits, salt, 64).toString("hex")
  if (candidate.length !== hash.length) return false
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(hash))
}

export async function createPairingCode(now = Date.now()): Promise<{ code: string; expiresAt: string }> {
  const first = String(crypto.randomInt(0, 10000)).padStart(4, "0")
  const second = String(crypto.randomInt(0, 10000)).padStart(4, "0")
  const code = `NX-${first}-${second}`
  const expiresAt = now + PAIRING_CODE_TTL_MS
  await mutate(async (state) => ({
    state: {
      ...state,
      pairing: { codeHash: hashPairingCode(`${first}${second}`), expiresAt, failedAttempts: 0 },
    },
    result: undefined,
  }))
  return { code, expiresAt: new Date(expiresAt).toISOString() }
}

export type PairResult =
  | { ok: true; token: string }
  | { ok: false; status: 400 | 410; error: string }

export async function pairWithCode(input: string, now = Date.now()): Promise<PairResult> {
  const digits = normalizePairingCode(input)
  if (!digits) {
    return { ok: false, status: 400, error: "Invalid pairing code" }
  }
  return mutate<PairResult>(async (state) => {
    const pairing = state.pairing
    if (!pairing) {
      return { state, result: { ok: false, status: 400, error: "Invalid pairing code" } }
    }
    if (!verifyPairingCode(digits, pairing.codeHash)) {
      const failedAttempts = pairing.failedAttempts + 1
      const exhausted = failedAttempts >= PAIRING_MAX_FAILED_ATTEMPTS
      return {
        state: {
          ...state,
          pairing: exhausted ? undefined : { ...pairing, failedAttempts },
        },
        result: { ok: false, status: 400, error: "Invalid pairing code" },
      }
    }
    if (pairing.expiresAt <= now) {
      return {
        state: { ...state, pairing: undefined },
        result: { ok: false, status: 410, error: "Pairing code expired. Generate a new code in SpatialPosters settings." },
      }
    }
    // Single-use: the code is consumed and any previous token is replaced.
    const token = crypto.randomBytes(32).toString("base64url")
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex")
    return {
      state: {
        ...state,
        pairing: undefined,
        tokenHash,
        connectedAt: new Date(now).toISOString(),
        lastError: null,
      },
      result: { ok: true, token },
    }
  })
}

// ---- Sync ----

function verifySyncToken(state: NoxMediaState, token: string | null): boolean {
  if (!state.tokenHash || !token) return false
  const candidate = crypto.createHash("sha256").update(token).digest("hex")
  if (candidate.length !== state.tokenHash.length) return false
  return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(state.tokenHash))
}

export type SyncResult =
  | { ok: true; stored: number; syncedAt: string }
  | { ok: false; status: 401; error: string }

/**
 * Replace the stored library with the pushed snapshot. The max-quality
 * computation happens in NoxMedia; values are stored exactly as sent.
 */
export async function syncTitles(
  token: string | null,
  titles: NoxMediaTitleQuality[],
  now = Date.now(),
): Promise<SyncResult> {
  return mutate<SyncResult>(async (state) => {
    if (!verifySyncToken(state, token)) {
      return { state, result: { ok: false, status: 401, error: "Invalid or revoked sync token" } }
    }
    const byKey: Record<string, NoxMediaTitleQuality> = {}
    const imdbIndex: Record<string, string> = {}
    for (const title of titles) {
      const key = title.tmdbId
        ? `${title.type}:${title.tmdbId}`
        : `imdb:${title.imdbId}`
      const clean: NoxMediaTitleQuality = {
        ...(title.tmdbId ? { tmdbId: title.tmdbId } : {}),
        type: title.type,
        resolution: title.resolution,
        format: title.format,
        fileCount: title.fileCount,
        ...(title.imdbId ? { imdbId: title.imdbId } : {}),
      }
      byKey[key] = clean
    }
    for (const [key, title] of Object.entries(byKey)) {
      if (title.imdbId) imdbIndex[title.imdbId] = key
    }
    const syncedAt = new Date(now).toISOString()
    return {
      state: {
        ...state,
        titles: byKey,
        imdbIndex,
        titleCount: Object.keys(byKey).length,
        syncedAt,
        lastError: null,
      },
      result: { ok: true, stored: Object.keys(byKey).length, syncedAt },
    }
  })
}

/** Record a sync failure from an authenticated client for the status row. */
export async function recordSyncError(token: string | null, message: string): Promise<void> {
  await mutate(async (state) => ({
    state: verifySyncToken(state, token) ? { ...state, lastError: message } : state,
    result: undefined,
  })).catch(() => {})
}

export async function isSyncTokenValid(token: string | null): Promise<boolean> {
  return verifySyncToken(await readState(), token)
}

// ---- Status / detect / disconnect ----

export type NoxMediaConnectionState = "connected" | "stale" | "not_connected"

export interface NoxMediaStatus {
  connected: boolean
  state: NoxMediaConnectionState
  stale: boolean
  connectedAt: string | null
  syncedAt: string | null
  titleCount: number
  pairingExpiresAt: string | null
  lastError: string | null
}

function statusFromState(state: NoxMediaState, now: number): NoxMediaStatus {
  const connected = !!state.tokenHash
  const syncedAtMs = state.syncedAt ? Date.parse(state.syncedAt) : NaN
  // Never synced is its own state (syncedAt null), not "stale": the UI
  // must not claim data is over 7 days old when no sync ever landed.
  const stale = connected && Number.isFinite(syncedAtMs) && now - syncedAtMs > STALE_AFTER_MS
  return {
    connected,
    state: !connected ? "not_connected" : stale ? "stale" : "connected",
    stale,
    connectedAt: state.connectedAt ?? null,
    syncedAt: state.syncedAt ?? null,
    titleCount: state.titleCount,
    pairingExpiresAt:
      state.pairing && state.pairing.expiresAt > now
        ? new Date(state.pairing.expiresAt).toISOString()
        : null,
    lastError: state.lastError ?? null,
  }
}

export async function getNoxMediaStatus(now = Date.now()): Promise<NoxMediaStatus> {
  return statusFromState(await readState(), now)
}

export interface NoxMediaDetectResult {
  connected: boolean
  state: NoxMediaConnectionState
  stale: boolean
  syncedAt: string | null
  found: boolean
  quality: {
    resolution: NoxMediaResolution
    format: NoxMediaFormat
    fileCount: number
    manualQuality: string
    badgeFormat: string
  } | null
}

export async function detectQuality(
  query: { tmdbId?: number; type?: NoxMediaMediaType; imdbId?: string },
  now = Date.now(),
): Promise<NoxMediaDetectResult> {
  const state = await readState()
  const status = statusFromState(state, now)
  const base = {
    connected: status.connected,
    state: status.state,
    stale: status.stale,
    syncedAt: status.syncedAt,
  }
  if (!status.connected) return { ...base, found: false, quality: null }

  let title: NoxMediaTitleQuality | undefined
  if (query.tmdbId && query.type) {
    title = state.titles[`${query.type}:${query.tmdbId}`]
  }
  if (!title && query.imdbId) {
    const key = state.imdbIndex[query.imdbId]
    if (key) title = state.titles[key]
  }
  if (!title) return { ...base, found: false, quality: null }
  return {
    ...base,
    found: true,
    quality: {
      resolution: title.resolution,
      format: title.format,
      fileCount: title.fileCount,
      manualQuality: mapResolutionToBadge(title.resolution),
      badgeFormat: mapFormatToBadge(title.format),
    },
  }
}

export async function disconnectNoxMedia(clearData: boolean): Promise<void> {
  await mutate(async (state) => ({
    state: clearData
      ? emptyState()
      : {
          ...state,
          pairing: undefined,
          tokenHash: undefined,
          connectedAt: undefined,
          lastError: null,
        },
    result: undefined,
  }))
}
