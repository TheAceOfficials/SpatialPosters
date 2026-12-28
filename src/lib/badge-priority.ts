import { BADGE_KEY_PREFIX, isPrefixedKey, badgeKey } from "./i18n"
import { isBadgeCategoryDisabled } from "./badge-categories"

export interface BadgeResult {
  type: "extra" | "rank"
  label: string
  rank?: number
  rankLabel?: string
  /** Canonical category ID (see badge-categories.ts). */
  category?: string
}

type T = (key: string, params?: Record<string, string | number>) => string

const _idT: T = (k) => k

export interface BadgeCandidateParams {
  mediaType: "movie" | "tv"
  upcomingRelease: string | null
  comingSoon?: boolean
  inTheaters?: boolean
  justAdded?: boolean
  isNewMovie: boolean
  isNewSeries: boolean
  isNewAnime?: boolean
  isNewEpisode?: boolean
  isBingeWorthy?: boolean
  newSeason?: string | null
  /** Pre-formatted short labels (dates already compact, e.g. "New Ep · 12 Jan"). */
  nextEpisodeLabel?: string | null
  returningSeasonLabel?: string | null
  onlyEpisodesLabel?: string | null
  seriesEnded?: boolean
  finalSeason?: boolean
  weekly?: boolean
  miniseries?: boolean
  returning?: boolean
  trueStory?: boolean
  basedOnBook?: boolean
  imdbRankLabel?: string | null
  certifiedFresh?: boolean
  verifiedHot?: boolean
  mustSee?: boolean
  hiddenGem?: boolean
  cultClassic?: boolean
  shortWatch?: boolean
  familyPick?: boolean
  adult18?: boolean
  animeRank: number | null
  trendRank: number | null
  award: string | null
  nomination: string | null
  studio: string | null
  director: string | null
  subGenre?: string | null
  isKDrama?: boolean
  imdbTop250?: boolean
  extra: string | null
  /** Category IDs the user switched off in Settings. */
  disabledCategories?: readonly string[] | null
}

interface Candidate {
  id: string
  result: BadgeResult
}

/**
 * Ordered badge candidates. Priority (highest first):
 * dated upcoming > chart rank > coming soon / in theaters >
 * dated next episode / returning season > new / just added / new season >
 * final season / weekly / new episode > award winner > IMDb rank >
 * certified fresh / verified hot / must-see > absolute cinema / nomination >
 * only episodes / miniseries / ended / binge-worthy / returning >
 * true story / from a book > hidden gem / cult classic >
 * sub-genre > K-Drama > director > studio > short watch / family / 18+ >
 * custom extra fallback.
 */
export function badgeCandidates(params: BadgeCandidateParams, _t?: T): Candidate[] {
  const t = _t || _idT
  const extra = (id: string, label: string): Candidate => ({ id, result: { type: "extra", label, category: id } })
  const out: Candidate[] = []
  const push = (cond: unknown, c: Candidate) => { if (cond) out.push(c) }

  push(params.upcomingRelease, extra("upcoming", params.upcomingRelease!))
  if (params.animeRank) out.push({ id: "rank", result: { type: "rank", label: t("badge.anime"), rank: params.animeRank, category: "rank" } })
  if (params.trendRank) {
    out.push({
      id: "rank",
      result: {
        type: "rank",
        label: t(params.mediaType === "movie" ? "badge.movie" : "badge.series"),
        rank: params.trendRank,
        category: "rank",
      },
    })
  }
  push(params.comingSoon, extra("comingSoon", t("badge.comingSoon")))
  push(params.inTheaters, extra("inTheaters", t("badge.inTheaters")))
  push(params.nextEpisodeLabel, extra("nextEpisode", params.nextEpisodeLabel!))
  push(params.returningSeasonLabel, extra("returningSeason", params.returningSeasonLabel!))
  push(params.justAdded, extra("justAdded", t("badge.justAdded")))
  push(params.isNewMovie, extra("new", t("badge.newMovie")))
  push(params.isNewAnime, extra("new", t("badge.newAnime")))
  push(params.isNewSeries, extra("new", t("badge.newSeries")))
  push(params.newSeason, extra("newSeason", params.newSeason!))
  push(params.finalSeason, extra("finalSeason", t("badge.finalSeason")))
  push(params.weekly, extra("weekly", t("badge.weekly")))
  push(params.isNewEpisode, extra("newEpisode", t("badge.newEpisode")))
  push(params.award, extra("awardWinner", params.award!))
  push(params.imdbRankLabel, extra("imdbRank", params.imdbRankLabel!))
  push(params.certifiedFresh, extra("certifiedFresh", t("badge.certifiedFresh")))
  push(params.verifiedHot, extra("verifiedHot", t("badge.verifiedHot")))
  push(params.mustSee, extra("mustSee", t("badge.mustSee")))
  push(params.imdbTop250, extra("absoluteCinema", t("badge.absoluteCinema")))
  push(params.nomination, extra("nomination", params.nomination!))
  push(params.onlyEpisodesLabel, extra("onlyEpisodes", params.onlyEpisodesLabel!))
  push(params.miniseries, extra("miniseries", t("badge.miniseries")))
  push(params.seriesEnded, extra("seriesEnded", t("badge.seriesEnded")))
  push(params.isBingeWorthy, extra("bingeWorthy", t("badge.bingeWorthy")))
  push(params.returning, extra("returning", t("badge.returning")))
  push(params.trueStory, extra("trueStory", t("badge.trueStory")))
  push(params.basedOnBook, extra("basedOnBook", t("badge.basedOnBook")))
  push(params.hiddenGem, extra("hiddenGem", t("badge.hiddenGem")))
  push(params.cultClassic, extra("cultClassic", t("badge.cultClassic")))
  push(params.subGenre, extra("subgenre", params.subGenre!))
  push(params.isKDrama, extra("kdrama", "K-Drama"))
  push(params.director, extra("director", params.director!))
  push(params.studio, extra("studio", params.studio!))
  push(params.shortWatch, extra("shortWatch", t("badge.shortWatch")))
  push(params.familyPick, extra("familyPick", t("badge.familyPick")))
  push(params.adult18, extra("adult18", t("badge.adult18")))
  push(params.extra, extra("extra", params.extra!))
  return out
}

export function computeBadge(params: BadgeCandidateParams, _t?: T): BadgeResult | null {
  const disabled = params.disabledCategories
  for (const c of badgeCandidates(params, _t)) {
    if (c.id !== "extra" && isBadgeCategoryDisabled(c.id, disabled)) continue
    const { category: _category, ...result } = c.result
    return result
  }
  return null
}

/**
 * Compute the Absolute Cinema badge from IMDb Top 250 membership.
 * Previously used voteAverage >= 8.3; now relies on IMDb Top 250.
 */
export function computeAbsoluteCinema(params: {
  mediaType: "movie" | "tv"
  imdbTop250: boolean
}, _t?: T): string | null {
  const t = _t || _idT
  if (params.mediaType === "movie" && params.imdbTop250) return t("badge.absoluteCinema")
  return null
}

function keyed(key: string): string {
  return `${BADGE_KEY_PREFIX}${key}`
}

export function getAllBadgeOptions(params: {
  upcomingRelease: string | null
  isNewMovie: boolean
  isNewSeries: boolean
  isNewAnime?: boolean
  newSeason?: string | null
  animeRank: number | null
  trendRank: number | null
  award: string | null
  nomination: string | null
  studio: string | null
  director: string | null
  subGenre?: string | null
  isKDrama?: boolean
  imdbTop250?: boolean
  extra: string | null
  mediaType: "movie" | "tv"
  voteAverage: number
  tvType: string | null | undefined
  tvStatus: string | null | undefined
  seasonCount?: number | null
  /** Additional pre-formatted category labels (new categories). */
  categoryLabels?: readonly (string | null | undefined)[]
}, _t?: T): string[] {
  const t = _t || _idT
  // Dedupe by resolved display label: legacy entries are i18n keys
  // ("__badge.absoluteCinema") while categoryLabels are already-resolved
  // plain labels ("Absolute Cinema"), so a plain Set kept both and the
  // picker showed the same category twice. First entry wins, which keeps
  // the keyed (locale-aware) variant.
  const seen = new Set<string>()
  const options: string[] = []
  const displayOf = (v: string) => (isPrefixedKey(v) ? t(badgeKey(v)) : v)
  const add = (v: string | null | undefined, identity?: string) => {
    if (!v) return
    const id = identity ?? displayOf(v).trim().toLowerCase()
    if (seen.has(id)) return
    seen.add(id)
    options.push(v)
  }
  add(params.upcomingRelease)
  if (params.isNewMovie) add(keyed("badge.newMovie"))
  if (params.isNewAnime) add(keyed("badge.newAnime"))
  if (params.isNewSeries) add(keyed("badge.newSeries"))
  // The pre-formatted new-season label ("New S2") is the same category as
  // the keyed generic label ("New season") — one identity for both.
  if (params.newSeason) add(keyed("badge.newSeason"), "cat:newSeason")
  if (params.trendRank) add(keyed(params.mediaType === "movie" ? "badge.movie" : "badge.series"))
  if (params.animeRank) add(keyed("badge.anime"))
  add(params.award)
  if (params.mediaType === "movie" && params.imdbTop250) add(keyed("badge.absoluteCinema"))
  add(params.nomination)
  add(params.subGenre)
  if (params.isKDrama) add("K-Drama")
  add(params.director)
  add(params.studio)
  for (const label of params.categoryLabels ?? []) {
    if (label && params.newSeason && label === params.newSeason) add(label, "cat:newSeason")
    else add(label)
  }
  if (params.mediaType === "tv") {
    const tLower = (params.tvType || "").toLowerCase()
    const sLower = (params.tvStatus || "").toLowerCase()
    const isEnded = sLower === "ended" || sLower === "canceled" || sLower === "cancelled" || sLower === "fine" || sLower === "concluso"
    const isSeason1 = typeof params.seasonCount === "number" ? params.seasonCount <= 1 : (params.isNewSeries || params.isNewAnime)
    if (tLower === "miniseries" || tLower === "miniserie" || tLower.includes("limited")) add(keyed("badge.miniseries"))
    if ((sLower === "returning series" || sLower === "in corso") && !isSeason1) add(keyed("badge.returning"))
    if (isEnded) {
      add(keyed("badge.bingeWorthy"))
      add(keyed("badge.seriesEnded"))
    } else {
      add(keyed("badge.newEpisode"))
    }
  }
  return options
}

/**
 * Map a saved custom badge value onto the picker option that represents it.
 * Saved values may be plain resolved labels ("Absolute Cinema") while the
 * deduped option is the keyed variant ("__badge.absoluteCinema"); without
 * this the select value matches no option (or a duplicate plain option had
 * to be appended). Returns the matching option value, or null.
 */
export function matchBadgeOptionValue(
  options: readonly string[],
  saved: string | null | undefined,
  _t?: T,
): string | null {
  if (!saved) return null
  if (options.includes(saved)) return saved
  const t = _t || _idT
  const displayOf = (v: string) => (isPrefixedKey(v) ? t(badgeKey(v)) : v).trim().toLowerCase()
  const target = displayOf(saved)
  return options.find((o) => displayOf(o) === target) ?? null
}
