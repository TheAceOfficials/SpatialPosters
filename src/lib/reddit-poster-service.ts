import { cacheGet, cacheSet } from "./cache"

/**
 * Reddit community posters bridge (r/SpatialPosters).
 *
 * Posts in the subreddit carry a `[TMDB: <id>]` tag in the title/body; this
 * service finds them for a given TMDB id and returns their poster images.
 *
 * Reliability notes (why this is not a plain RSS/JSON fetch any more):
 * - Reddit shut down unauthenticated `.json` endpoints (May 2026) and RSS
 *   feeds (13 Nov 2026). Both now answer 403/404 to logged-out traffic,
 *   especially from datacenter IPs (Vercel). The old RSS-only bridge
 *   therefore "sometimes worked" (warm in-memory cache / staged rollout)
 *   and mostly returned nothing.
 * - Primary path is now the official OAuth API (app-only token) when
 *   REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET are configured. Without
 *   credentials we still try the public JSON endpoint, but report an
 *   honest `blocked` / `not_configured` status instead of pretending
 *   there are simply no posters.
 * - Search indexing lags new posts, so we merge the subreddit search
 *   results with a scan of the newest posts and filter locally. A poster
 *   posted minutes ago is detected even before Reddit search indexes it.
 * - Failures are never cached; empty results get a short TTL; the last
 *   good result is kept as a stale fallback so a transient Reddit block
 *   does not empty the tab.
 */

export interface RedditPoster {
  id: string
  title: string
  url: string // The high-res image URL
  author: string
  upvotes: number
  flair: string | null
  permalink: string
}

export type RedditBridgeStatus =
  | "ok"
  | "no_results"
  | "blocked"
  | "rate_limited"
  | "not_configured"
  | "error"

export interface RedditBridgeResult {
  posters: RedditPoster[]
  status: RedditBridgeStatus
  source: "oauth" | "public" | "cache" | "stale-cache" | "none"
}

const SUBREDDIT = "SpatialPosters"
const USER_AGENT =
  process.env.REDDIT_USER_AGENT || "web:SpatialPosters:v1.10 (by /u/TheAceOfficials)"
const POSITIVE_TTL = 6 * 60 * 60 * 1000 // 6 hours
const EMPTY_TTL = 5 * 60 * 1000 // 5 minutes: new posts appear quickly
const STALE_TTL = 7 * 24 * 60 * 60 * 1000 // last-good fallback
const FETCH_TIMEOUT_MS = 8000
const MAX_RETRIES = 2

// ---------------------------------------------------------------------------
// Tag matching / image extraction (pure, unit-tested)
// ---------------------------------------------------------------------------

/** Tolerant `[TMDB: 550]` tag matcher: spacing/case/separator variants. */
export function hasTmdbTag(text: string, tmdbId: string): boolean {
  if (!text) return false
  const re = new RegExp(`\\[\\s*tmdb\\s*[:#\\-]?\\s*${tmdbId}\\s*\\]`, "i")
  if (re.test(text)) return true
  // Bare `TMDB: 550` / `TMDB #550` without brackets, word-bounded so a
  // longer id (5501) never matches a shorter one (550).
  return new RegExp(`\\btmdb\\s*[:#]\\s*${tmdbId}(?!\\d)`, "i").test(text)
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
}

const IMAGE_URL_RE = /\.(?:jpe?g|png|webp)(?:\?.*)?$/i

function isImageUrl(url: string): boolean {
  if (!url) return false
  if (IMAGE_URL_RE.test(url)) return true
  try {
    const host = new URL(url).hostname
    return host === "i.redd.it" || host === "preview.redd.it"
  } catch {
    return false
  }
}

interface RedditPostData {
  id?: string
  title?: string
  selftext?: string
  author?: string
  score?: number
  link_flair_text?: string | null
  permalink?: string
  url?: string
  url_overridden_by_dest?: string
  post_hint?: string
  is_gallery?: boolean
  media_metadata?: Record<
    string,
    { status?: string; s?: { u?: string; gif?: string }; p?: Array<{ u?: string }> }
  >
  gallery_data?: { items?: Array<{ media_id?: string }> }
  preview?: { images?: Array<{ source?: { url?: string } }> }
  crosspost_parent_list?: RedditPostData[]
  over_18?: boolean
  removed_by_category?: string | null
}

/** All poster image URLs for one post, best first, de-duplicated. */
export function extractPostImages(post: RedditPostData): string[] {
  const out: string[] = []
  const push = (u?: string | null) => {
    if (!u) return
    const clean = decodeEntities(u)
    if (isImageUrl(clean) && !out.includes(clean)) out.push(clean)
  }

  // Gallery posts: every gallery item, in gallery order.
  if (post.media_metadata) {
    const order = post.gallery_data?.items?.map((i) => i.media_id).filter(Boolean) as
      | string[]
      | undefined
    const ids = order?.length ? order : Object.keys(post.media_metadata)
    for (const id of ids) {
      const meta = post.media_metadata[id]
      if (meta && meta.status !== "failed") push(meta.s?.u || meta.s?.gif)
    }
  }

  push(post.url_overridden_by_dest)
  push(post.url)
  // Preview source is a resized copy; only a fallback when nothing direct.
  if (out.length === 0) push(post.preview?.images?.[0]?.source?.url)

  // Crossposts carry the image on the parent.
  if (out.length === 0 && post.crosspost_parent_list?.length) {
    for (const parent of post.crosspost_parent_list) {
      for (const u of extractPostImages(parent)) push(u)
    }
  }
  return out
}

function flairFor(post: RedditPostData): string {
  if (post.link_flair_text) return post.link_flair_text
  const t = (post.title || "").toLowerCase()
  if (t.includes("text")) return "Text Poster"
  if (t.includes("clean")) return "Clean Poster"
  return "Reddit Poster"
}

/** Convert raw listing children to posters for one TMDB id. */
export function postersFromListing(children: unknown, tmdbId: string): RedditPoster[] {
  if (!Array.isArray(children)) return []
  const posters: RedditPoster[] = []
  const seen = new Set<string>()
  for (const child of children) {
    const post = (child as { data?: RedditPostData })?.data
    if (!post || post.removed_by_category) continue
    const haystack = `${post.title || ""}\n${post.selftext || ""}\n${post.link_flair_text || ""}`
    if (!hasTmdbTag(haystack, tmdbId)) continue
    const images = extractPostImages(post)
    images.forEach((url, i) => {
      if (seen.has(url)) return
      seen.add(url)
      posters.push({
        id: images.length > 1 ? `${post.id || url}-${i}` : post.id || url,
        title: post.title || `Post for TMDB ${tmdbId}`,
        url,
        author: post.author || "Unknown",
        upvotes: typeof post.score === "number" ? post.score : 0,
        flair: flairFor(post),
        permalink: post.permalink
          ? `https://www.reddit.com${post.permalink}`
          : `https://www.reddit.com/r/${SUBREDDIT}/search?q=${tmdbId}`,
      })
    })
  }
  // Deterministic: most upvoted first, then title, then id.
  posters.sort(
    (a, b) =>
      b.upvotes - a.upvotes || a.title.localeCompare(b.title) || a.id.localeCompare(b.id),
  )
  return posters
}

// ---------------------------------------------------------------------------
// Fetch layer: timeout + retry/backoff honoring Retry-After
// ---------------------------------------------------------------------------

export interface FetchOutcome {
  ok: boolean
  status: number
  json: unknown
  rateLimited: boolean
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function fetchJsonWithRetry(
  url: string,
  headers: Record<string, string>,
  fetchImpl: typeof fetch = fetch,
): Promise<FetchOutcome> {
  let lastStatus = 0
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
      lastStatus = res.status
      if (res.ok) {
        const json = await res.json().catch(() => null)
        return { ok: json !== null, status: res.status, json, rateLimited: false }
      }
      const retryable = res.status === 429 || res.status >= 500
      if (!retryable || attempt === MAX_RETRIES) {
        return { ok: false, status: res.status, json: null, rateLimited: res.status === 429 }
      }
      const retryAfter = Number(res.headers.get("retry-after"))
      const backoff =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 5000)
          : Math.min(500 * 2 ** attempt, 4000) + Math.random() * 250
      await sleep(backoff)
    } catch {
      // Network error / timeout: retry with backoff, then give up.
      if (attempt === MAX_RETRIES) {
        return { ok: false, status: lastStatus, json: null, rateLimited: false }
      }
      await sleep(Math.min(500 * 2 ** attempt, 4000) + Math.random() * 250)
    }
  }
  return { ok: false, status: lastStatus, json: null, rateLimited: lastStatus === 429 }
}

// ---------------------------------------------------------------------------
// OAuth (app-only) — optional, config-driven
// ---------------------------------------------------------------------------

interface TokenCache {
  token: string
  expiresAt: number
}
let tokenCache: TokenCache | null = null

export function redditCredentialsConfigured(): boolean {
  return Boolean(process.env.REDDIT_CLIENT_ID && process.env.REDDIT_CLIENT_SECRET)
}

async function getOAuthToken(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const clientId = process.env.REDDIT_CLIENT_ID
  const clientSecret = process.env.REDDIT_CLIENT_SECRET
  if (!clientId || !clientSecret) return null
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token

  // Script-type apps use the password grant with the owner's account;
  // web-type apps use client_credentials for an app-only token.
  const username = process.env.REDDIT_USERNAME
  const password = process.env.REDDIT_PASSWORD
  const body =
    username && password
      ? new URLSearchParams({ grant_type: "password", username, password })
      : new URLSearchParams({ grant_type: "client_credentials" })

  try {
    const res = await fetchImpl("https://www.reddit.com/api/v1/access_token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": USER_AGENT,
      },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error(`[Reddit API] OAuth token request failed: ${res.status}`)
      return null
    }
    const data = (await res.json().catch(() => null)) as {
      access_token?: string
      expires_in?: number
    } | null
    if (!data?.access_token) return null
    tokenCache = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    }
    return tokenCache.token
  } catch (error) {
    console.error("[Reddit API] OAuth token exception:", error)
    return null
  }
}

/** Test hook: forget the cached OAuth token. */
export function resetRedditTokenCache(): void {
  tokenCache = null
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

async function fetchFromReddit(
  tmdbId: string,
  fetchImpl: typeof fetch,
): Promise<RedditBridgeResult> {
  const token = await getOAuthToken(fetchImpl)
  const base = token ? "https://oauth.reddit.com" : "https://www.reddit.com"
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const q = encodeURIComponent(`TMDB ${tmdbId}`)
  const urls = [
    // Search finds older posts; may lag brand-new ones.
    `${base}/r/${SUBREDDIT}/search.json?q=${q}&restrict_sr=on&sort=new&limit=100&raw_json=1`,
    // Newest-posts scan catches posts search has not indexed yet.
    `${base}/r/${SUBREDDIT}/new.json?limit=100&raw_json=1`,
  ]

  const children: unknown[] = []
  let sawOk = false
  let sawBlocked = false
  let sawRateLimited = false

  for (const url of urls) {
    const outcome = await fetchJsonWithRetry(url, headers, fetchImpl)
    if (outcome.ok) {
      sawOk = true
      const listing = outcome.json as { data?: { children?: unknown[] } } | null
      if (Array.isArray(listing?.data?.children)) children.push(...listing.data.children)
    } else if (outcome.rateLimited) {
      sawRateLimited = true
    } else if (outcome.status === 401 || outcome.status === 403 || outcome.status === 404) {
      sawBlocked = true
      if (outcome.status === 401 && token) resetRedditTokenCache()
    }
    // One good listing is enough when it already has matching posters.
    // We still need the new-posts scan when search found nothing
    // (index lag) — that is exactly the "post not detected" case.
    if (sawOk && postersFromListing(children, tmdbId).length > 0) break
  }

  if (!sawOk) {
    if (sawRateLimited) return { posters: [], status: "rate_limited", source: "none" }
    if (sawBlocked) {
      return {
        posters: [],
        status: token || redditCredentialsConfigured() ? "blocked" : "not_configured",
        source: "none",
      }
    }
    return { posters: [], status: "error", source: "none" }
  }

  const posters = postersFromListing(children, tmdbId)
  return {
    posters,
    status: posters.length > 0 ? "ok" : "no_results",
    source: token ? "oauth" : "public",
  }
}

export async function fetchRedditPostersWithStatus(
  tmdbId: string,
  forceRefetch = false,
  fetchImpl: typeof fetch = fetch,
): Promise<RedditBridgeResult> {
  const cacheKey = `reddit_posters_${tmdbId}`
  const staleKey = `reddit_posters_stale_${tmdbId}`

  if (!forceRefetch) {
    const cached = cacheGet<RedditPoster[]>(cacheKey)
    if (cached) {
      return {
        posters: cached,
        status: cached.length > 0 ? "ok" : "no_results",
        source: "cache",
      }
    }
  }

  const result = await fetchFromReddit(tmdbId, fetchImpl)

  if (result.status === "ok" || result.status === "no_results") {
    // Only successful lookups are cached. Failures never poison the cache.
    cacheSet(
      cacheKey,
      result.posters,
      ["reddit-posters"],
      result.posters.length > 0 ? POSITIVE_TTL : EMPTY_TTL,
    )
    if (result.posters.length > 0) {
      cacheSet(staleKey, result.posters, ["reddit-posters"], STALE_TTL)
    }
    return result
  }

  // Blocked / rate-limited / error: serve the last good result if we have
  // one, so a transient Reddit block does not empty the tab.
  const stale = cacheGet<RedditPoster[]>(staleKey)
  if (stale && stale.length > 0) {
    return { posters: stale, status: result.status, source: "stale-cache" }
  }
  return result
}

/** Back-compat wrapper: posters only. */
export async function fetchRedditPosters(
  tmdbId: string,
  forceRefetch = false,
): Promise<RedditPoster[]> {
  const { posters } = await fetchRedditPostersWithStatus(tmdbId, forceRefetch)
  return posters
}
