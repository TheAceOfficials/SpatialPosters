import { BADGE_KEY_PREFIX } from "./i18n"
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
}): string[] {
  const options = new Set<string>()
  if (params.upcomingRelease) options.add(params.upcomingRelease)
  if (params.isNewMovie) options.add(keyed("badge.newMovie"))
  if (params.isNewAnime) options.add(keyed("badge.newAnime"))
  if (params.isNewSeries) options.add(keyed("badge.newSeries"))
  if (params.newSeason) options.add(keyed("badge.newSeason"))
  if (params.trendRank) options.add(keyed(params.mediaType === "movie" ? "badge.movie" : "badge.series"))
  if (params.animeRank) options.add(keyed("badge.anime"))
  if (params.award) options.add(params.award)
  if (params.mediaType === "movie" && params.imdbTop250) options.add(keyed("badge.absoluteCinema"))
  if (params.nomination) options.add(params.nomination)
  if (params.subGenre) options.add(params.subGenre)
  if (params.isKDrama) options.add("K-Drama")
  if (params.director) options.add(params.director)
  if (params.studio) options.add(params.studio)
  for (const label of params.categoryLabels ?? []) {
    if (label) options.add(label)
  }
  if (params.mediaType === "tv") {
    const tLower = (params.tvType || "").toLowerCase()
    const sLower = (params.tvStatus || "").toLowerCase()
    const isEnded = sLower === "ended" || sLower === "canceled" || sLower === "cancelled" || sLower === "fine" || sLower === "concluso"
    const isSeason1 = typeof params.seasonCount === "number" ? params.seasonCount <= 1 : (params.isNewSeries || params.isNewAnime)
    if (tLower === "miniseries" || tLower === "miniserie" || tLower.includes("limited")) options.add(keyed("badge.miniseries"))
    if ((sLower === "returning series" || sLower === "in corso") && !isSeason1) options.add(keyed("badge.returning"))
    if (isEnded) {
      options.add(keyed("badge.bingeWorthy"))
      options.add(keyed("badge.seriesEnded"))
    } else {
      options.add(keyed("badge.newEpisode"))
    }
  }
  options.delete("")
  return [...options]
}
