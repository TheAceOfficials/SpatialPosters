/**
 * Shared poster truth for badge computation.
 * Used by both the server route and client hooks, ensuring the same badge
 * logic applies in preview (WYSIWYG) and final poster.
 */
import { computeBadge, computeAbsoluteCinema, badgeCandidates, type BadgeResult } from "./badge-priority"
import { getAwardBadgeLabel, getNominationBadgeLabel } from "./awards"
import { getUpcomingReleaseLabel } from "./release-badge"
import { getAllSubGenreMatches } from "./subgenres"

export type BadgeT = (key: string, params?: Record<string, string | number>) => string

export interface BadgeReleaseDates {
  /** Earliest theatrical (type 2/3) date, ISO. */
  theatrical?: string | null
  /** Earliest digital (type 4) date, ISO. */
  digital?: string | null
  /** Earliest physical/TV (type 5/6) date, ISO. */
  home?: string | null
  /** Certification from release_dates/content_ratings (IN preferred, then US). */
  certification?: string | null
}

export interface BadgeInput {
  mediaType: "movie" | "tv"
  releaseDate: string | null
  firstAirDate: string | null
  /** Ultima messa in onda (serie TV) — per il badge "Nuova stagione". */
  lastAirDate: string | null
  /** Numero di stagioni TMDB — per il suffisso "S2" del badge "Nuova stagione". */
  seasonCount: number | null
  /** Origin country di network + production companies (ISO-3166) — per "K-Drama". */
  originCountries: string[]
  voteAverage: number
  voteCount?: number | null
  trendRank: number | null
  animeRank: number | null
  awards: string[]
  nominations: string[]
  studios: string[]
  director: string | null
  tvType: string | null | undefined
  tvStatus: string | null | undefined
  /** TMDB status for movies (Released / Post Production / Planned / ...). */
  movieStatus?: string | null
  networkLogoMatched?: boolean
  keywords?: string[]
  /** IMDb Top 250 badge flag — resolved externally (async fetch). */
  imdbTop250?: boolean
  /** Exact IMDb Top 250 rank (1..250) when known. */
  imdbRank?: number | null
  nextEpisode?: { airDate: string | null; seasonNumber?: number | null; episodeNumber?: number | null; episodeType?: string | null } | null
  episodeCount?: number | null
  runtimeMinutes?: number | null
  genreIds?: readonly number[]
  genreNames?: readonly string[]
  releaseDates?: BadgeReleaseDates | null
  /** Aggregated source scores on a 0-10 scale (MDBList pipeline, when present). */
  ratingScores?: Record<string, number> | null
  /** Category IDs switched off in Settings. */
  disabledCategories?: readonly string[] | null
  /** Injectable clock for tests. */
  nowMs?: number
}

export interface ComputedTopBadge {
  readonly badge: BadgeResult | null
  readonly upcomingRelease: string | null
  readonly isNewMovie: boolean
  readonly isNewSeries: boolean
  readonly isNewAnime?: boolean
  readonly newSeason: string | null
  readonly extraFallback: string | null
  readonly awardBadge: string | null
  readonly studioBadge: string | null
  readonly subGenreBadge: string | null
  /** All candidate labels in priority order (for the manual badge picker). */
  readonly categoryLabels: string[]
}

export function isNetworkStudio(studioName: string | null): boolean {
  if (!studioName) return false
  const lower = studioName.toLowerCase().trim()
  return !!(
    lower.includes("netflix") ||
    lower.includes("hbo") || lower === "max" ||
    lower.includes("disney") ||
    lower.includes("prime") || lower.includes("amazon") || lower.includes("mgm") || lower.includes("metro-goldwyn") || lower.includes("metro goldwyn") ||
    lower.includes("apple") ||
    lower.includes("paramount") ||
    lower === "rai" || lower.startsWith("rai ") ||
    lower.includes("crunchyroll")
  )
}

/**
 * Check if content is anime based on anime rank, keywords, or tvType.
 */
export function isAnimeContent(input: { animeRank?: number | null; keywords?: string[]; tvType?: string | null }): boolean {
  if (typeof input.animeRank === "number" && Number.isFinite(input.animeRank)) return true
  if (input.keywords?.some((k) => k.toLowerCase().includes("anime"))) return true
  if ((input.tvType || "").toLowerCase().includes("anime")) return true
  return false
}

const DAY_MS = 24 * 60 * 60 * 1000

function parseTime(raw?: string | null): number {
  if (!raw) return NaN
  const time = new Date(raw).getTime()
  return Number.isFinite(time) ? time : NaN
}

/** Compact poster date: "12 Jan" (year only when it is not the current year). */
export function formatBadgeDate(raw: string, nowMs: number, locale?: string): string {
  const date = new Date(raw)
  if (!Number.isFinite(date.getTime())) return raw
  void nowMs
  // Compact "12 Jan" in every locale: day + short month, no year (these
  // badges only cover the next ~120 days, so the year is never ambiguous
  // on a poster and dropping it keeps the tab short).
  const day = date.getUTCDate()
  const month = date.toLocaleDateString(locale || "en-GB", { month: "short", timeZone: "UTC" })
  return `${day} ${month.replace(".", "")}`
}

const ENDED_STATUSES = new Set([
  "ended", "canceled", "cancelled", "fine", "concluso", "conclusa",
  "terminata", "terminato", "finita", "finito",
])

export function isEndedStatus(status?: string | null): boolean {
  return ENDED_STATUSES.has((status || "").trim().toLowerCase())
}

export function isMiniseriesType(tvType?: string | null): boolean {
  const tLower = (tvType || "").toLowerCase()
  return tLower === "miniseries" || tLower === "miniserie" || tLower.includes("limited")
}

const TRUE_STORY_KEYWORDS = new Set(["based on true story", "based on a true story"])
const BASED_ON_BOOK_KEYWORDS = new Set([
  "based on novel or book", "based on novel", "based on book",
  "based on young adult novel", "based on manga", "based on comic book",
])

function hasKeyword(keywords: readonly string[] | undefined, set: ReadonlySet<string>): boolean {
  return !!keywords?.some((k) => set.has(k.toLowerCase().trim()))
}

/**
 * Badge "Nuova stagione": serie TV in corso con ultima messa in onda recente (<14gg)
 * ma prima messa in onda vecchia (altrimenti è "Nuova serie" / "Nuovo anime", non nuova stagione).
 * Restituisce una stringa pulita e minimale "badge.newSeason" (es. "New season").
 */
export function getNewSeasonLabel(input: {
  lastAirDate?: string | null
  firstAirDate?: string | null
  seasonCount?: number | null
  tvStatus?: string | null
  t: BadgeT
  nowMs?: number
}): string | null {
  if (isEndedStatus(input.tvStatus)) return null
  const count = input.seasonCount
  if (typeof count === "number" && Number.isFinite(count) && count <= 1) {
    return null
  }
  const now = input.nowMs ?? Date.now()
  const TWO_WEEKS_MS = 14 * DAY_MS
  const lastTime = parseTime(input.lastAirDate)
  if (!Number.isFinite(lastTime)) return null
  if (!(lastTime <= now && (now - lastTime) < TWO_WEEKS_MS)) return null
  const firstTime = parseTime(input.firstAirDate)
  if (Number.isFinite(firstTime) && firstTime <= now && (now - firstTime) < TWO_WEEKS_MS) return null
  return input.t("badge.newSeason")
}

/**
 * True se almeno un origin country di network/production è KR (K-Drama).
 * Confronto case-insensitive su codici ISO-3166 già normalizzati da TMDB.
 */
export function isKDramaOrigin(originCountries: readonly string[] | undefined | null): boolean {
  return !!originCountries?.some((c) => c?.trim().toUpperCase() === "KR")
}

/**
 * Single entry point for badge computation — shared by server (route.ts)
 * and client (usePosterSave.ts, poster-url.ts).
 * Returns both the final badge and intermediate values so callers can
 * use them for save logic without recomputing.
 */
export function computeTopBadge(input: BadgeInput, t: BadgeT, locale?: string): ComputedTopBadge {
  const now = input.nowMs ?? Date.now()
  const TWO_WEEKS_MS = 14 * DAY_MS
  const releaseTime = parseTime(input.releaseDate)
  const firstAirTime = parseTime(input.firstAirDate)
  const lastAirTime = parseTime(input.lastAirDate)
  const primaryTime = input.mediaType === "movie" ? releaseTime : firstAirTime

  const isNewMovie = input.mediaType === "movie" && Number.isFinite(releaseTime)
    ? releaseTime <= now && (now - releaseTime) < TWO_WEEKS_MS
    : false

  const isEndedOrCanceled = input.mediaType === "tv" && isEndedStatus(input.tvStatus)
  // "Ended" is the fresh news (ended within 90 days); older ended series
  // fall through to Binge-Worthy.
  const seriesEnded = isEndedOrCanceled && Number.isFinite(lastAirTime)
    ? lastAirTime <= now && (now - lastAirTime) < 90 * DAY_MS
    : isEndedOrCanceled && !Number.isFinite(lastAirTime)
  const isBingeWorthy = isEndedOrCanceled && !seriesEnded

  const isAnime = isAnimeContent(input)
  const isFreshSeries = input.mediaType === "tv" && Number.isFinite(firstAirTime)
    ? firstAirTime <= now && (now - firstAirTime) < TWO_WEEKS_MS
    : false
  const isNewAnime = isFreshSeries && isAnime
  const isNewSeries = isFreshSeries && !isAnime

  // --- Release timing -------------------------------------------------------
  const upcomingReleaseRaw = getUpcomingReleaseLabel({
    mediaType: input.mediaType,
    releaseDate: input.releaseDate,
    firstAirDate: input.firstAirDate,
    locale: locale || "it",
    t,
  })
  const statusLower = (input.mediaType === "movie" ? input.movieStatus : input.tvStatus || "")?.toLowerCase() ?? ""
  const unreleasedStatus = ["planned", "in production", "post production", "rumored", "pilot"]
    .some((s) => statusLower.includes(s))
  const futurePrimary = Number.isFinite(primaryTime) && primaryTime > now
  const farFuture = futurePrimary && primaryTime - now > 180 * DAY_MS
  // Coming Soon: announced but no near dated release. Inside ~6 months the
  // dated "Upcoming {date}" badge wins; beyond that (or with an unreleased
  // status and no date at all) the short "Coming Soon" label shows instead.
  const upcomingRelease = farFuture ? null : upcomingReleaseRaw
  const comingSoon = farFuture || (!upcomingRelease && unreleasedStatus)

  const theatricalTime = parseTime(input.releaseDates?.theatrical)
  const digitalTime = parseTime(input.releaseDates?.digital)
  const homeTime = parseTime(input.releaseDates?.home)
  const homeReleased = (Number.isFinite(digitalTime) && digitalTime <= now)
    || (Number.isFinite(homeTime) && homeTime <= now)
  // In Theaters: theatrical window open (<=60d) and no home release yet.
  // Requires real release_dates data — never guessed from release_date alone.
  const inTheaters = input.mediaType === "movie"
    && Number.isFinite(theatricalTime)
    && theatricalTime <= now && (now - theatricalTime) < 60 * DAY_MS
    && !homeReleased
  // Just Added: digital release landed in the last 14 days (movie), or the
  // title itself is 14-45 days old (just past the "New" window).
  const justAddedDigital = input.mediaType === "movie" && Number.isFinite(digitalTime)
    && digitalTime <= now && (now - digitalTime) < TWO_WEEKS_MS
  const justAddedWindow = Number.isFinite(primaryTime)
    && primaryTime <= now && (now - primaryTime) >= TWO_WEEKS_MS && (now - primaryTime) < 45 * DAY_MS
  const justAdded = justAddedDigital || justAddedWindow

  // --- Episodes / seasons ---------------------------------------------------
  const newSeason = input.mediaType === "tv" && !isEndedOrCanceled
    ? getNewSeasonLabel({
        lastAirDate: input.lastAirDate,
        firstAirDate: input.firstAirDate,
        seasonCount: input.seasonCount,
        tvStatus: input.tvStatus,
        t,
        nowMs: now,
      })
    : null

  const nextEpTime = parseTime(input.nextEpisode?.airDate)
  const nextEpSeason = input.nextEpisode?.seasonNumber ?? null
  const isReturningSeasonEp = input.mediaType === "tv" && !isEndedOrCanceled
    && Number.isFinite(nextEpTime) && nextEpTime > now && (nextEpTime - now) < 120 * DAY_MS
    && typeof nextEpSeason === "number" && nextEpSeason > 1
    && typeof input.nextEpisode?.episodeNumber === "number" && input.nextEpisode.episodeNumber <= 1
  const returningSeasonLabel = isReturningSeasonEp
    ? t("badge.returningSeason", { n: nextEpSeason!, date: formatBadgeDate(input.nextEpisode!.airDate!, now, locale) })
    : null
  const nextEpisodeLabel = input.mediaType === "tv" && !isEndedOrCanceled && !returningSeasonLabel
    && Number.isFinite(nextEpTime) && nextEpTime > now && (nextEpTime - now) < 30 * DAY_MS
    ? t("badge.nextEpisode", { date: formatBadgeDate(input.nextEpisode!.airDate!, now, locale) })
    : null

  const isNewEpisode = input.mediaType === "tv" && !isEndedOrCanceled && !newSeason && Number.isFinite(lastAirTime)
    ? lastAirTime <= now && (now - lastAirTime) < TWO_WEEKS_MS && Number.isFinite(firstAirTime) && (now - firstAirTime) >= TWO_WEEKS_MS
    : false

  const finalSeason = input.mediaType === "tv" && !isEndedOrCanceled && (
    (input.nextEpisode?.episodeType || "").toLowerCase() === "finale"
    || hasKeyword(input.keywords, new Set(["final season"]))
  )
  const weekly = input.mediaType === "tv" && !isEndedOrCanceled
    && Number.isFinite(nextEpTime) && nextEpTime > now && (nextEpTime - now) <= 7 * DAY_MS
    && Number.isFinite(lastAirTime) && lastAirTime <= now && (now - lastAirTime) <= 10 * DAY_MS

  const miniseries = input.mediaType === "tv" && isMiniseriesType(input.tvType)
  const epCount = input.episodeCount
  const onlyEpisodesLabel = input.mediaType === "tv"
    && typeof epCount === "number" && Number.isInteger(epCount) && epCount >= 1 && epCount <= 8
    && (miniseries || (isEndedOrCanceled && (input.seasonCount ?? 1) <= 1))
    ? t("badge.onlyEpisodes", { n: epCount })
    : null
  const returning = input.mediaType === "tv" && !isEndedOrCanceled
    && (statusLower === "returning series" || statusLower === "in corso")
    && (input.seasonCount ?? 0) > 1

  // --- Acclaim --------------------------------------------------------------
  const awardBadge = input.awards.length ? getAwardBadgeLabel(input.awards, t) : null
  const nomination = !awardBadge && input.nominations.length
    ? getNominationBadgeLabel(input.nominations, t)
    : null
  const imdbRankLabel = typeof input.imdbRank === "number" && input.imdbRank >= 1 && input.imdbRank <= 250
    ? t("badge.imdbRank", { rank: input.imdbRank })
    : null
  // MDBList source scores are 0-10. Thresholds mirror the public
  // certification bars (RT critics 75%, RT audience 90%, Metacritic 81);
  // review-count requirements are not in this payload, so these activate
  // only when the aggregated pipeline actually returned the source.
  const scores = input.ratingScores ?? {}
  const certifiedFresh = (scores.tomatoes ?? 0) >= 7.5
  const verifiedHot = (scores.popcorntime ?? 0) >= 9.0
  const mustSee = (scores.metacritic ?? 0) >= 8.1

  const year = Number.isFinite(primaryTime) ? new Date(primaryTime).getFullYear() : null
  const voteCount = input.voteCount ?? null
  const hiddenGem = input.voteAverage >= 7.8
    && typeof voteCount === "number" && voteCount >= 100 && voteCount <= 3000
  const cultClassic = year !== null && year <= 2010
    && input.voteAverage >= 7.8
    && typeof voteCount === "number" && voteCount >= 1000

  // --- Story / identity -----------------------------------------------------
  const trueStory = hasKeyword(input.keywords, TRUE_STORY_KEYWORDS)
  const basedOnBook = hasKeyword(input.keywords, BASED_ON_BOOK_KEYWORDS)
  const subGenreMatches = getAllSubGenreMatches(input.keywords || [], locale)
    .filter((m) => !m.key.startsWith("demographic-") || isAnime)
  const subGenreBadge = subGenreMatches[0]?.label ?? null

  const studioBadge = input.studios.length ? input.studios[0] : null
  const isNetStudio = isNetworkStudio(studioBadge)
  const studio = (input.networkLogoMatched || isNetStudio) ? null : studioBadge
  const extraFallback = computeAbsoluteCinema({
    mediaType: input.mediaType,
    imdbTop250: !!input.imdbTop250,
  }, t)

  // --- Extra picks ----------------------------------------------------------
  const shortWatch = input.mediaType === "movie"
    && typeof input.runtimeMinutes === "number"
    && input.runtimeMinutes >= 40 && input.runtimeMinutes <= 95
  const cert = (input.releaseDates?.certification || "").trim().toUpperCase()
  const isFamilyGenre = (input.genreIds ?? []).includes(10751)
    || (input.genreNames ?? []).some((g) => g.toLowerCase() === "family")
  const familyCert = ["", "G", "PG", "U", "UA", "U/A", "TV-G", "TV-PG", "TV-Y", "TV-Y7"].includes(cert)
  const familyPick = isFamilyGenre && familyCert && input.voteAverage >= 6.5
  const adult18 = ["A", "R", "NC-17", "18", "18+", "TV-MA", "X"].includes(cert)

  const params = {
    mediaType: input.mediaType,
    upcomingRelease,
    comingSoon,
    inTheaters,
    justAdded,
    isNewMovie,
    isNewSeries,
    isNewAnime,
    isNewEpisode,
    isBingeWorthy,
    newSeason,
    nextEpisodeLabel,
    returningSeasonLabel,
    onlyEpisodesLabel,
    seriesEnded,
    finalSeason,
    weekly,
    miniseries,
    returning,
    trueStory,
    basedOnBook,
    imdbRankLabel,
    certifiedFresh,
    verifiedHot,
    mustSee,
    hiddenGem,
    cultClassic,
    shortWatch,
    familyPick,
    adult18,
    animeRank: input.animeRank,
    trendRank: input.trendRank,
    award: awardBadge,
    nomination,
    studio,
    director: input.director,
    subGenre: subGenreBadge,
    isKDrama: isKDramaOrigin(input.originCountries),
    imdbTop250: !!input.imdbTop250,
    extra: extraFallback,
    disabledCategories: input.disabledCategories ?? null,
  }
  const badge = computeBadge(params, t)
  const categoryLabels = [...new Set(
    badgeCandidates(params, t)
      .filter((c) => c.result.type === "extra")
      .map((c) => c.result.label),
  )]

  return {
    badge,
    upcomingRelease,
    isNewMovie,
    isNewSeries,
    isNewAnime,
    newSeason,
    extraFallback,
    awardBadge,
    studioBadge,
    subGenreBadge,
    categoryLabels,
  }
}
