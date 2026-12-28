/**
 * Canonical registry for automatic top-badge categories.
 *
 * IDs are stable and language-independent: server defaults store the
 * disabled IDs, and badge selection filters candidates by ID before
 * priority selection (a disabled category yields to the next candidate).
 * Manual custom badges are never filtered here.
 */

export interface BadgeCategoryDef {
  id: string
  /** i18n key used for the Settings toggle label. */
  labelKey: string
  group: "release" | "rank" | "episodes" | "status" | "acclaim" | "story" | "extra"
}

export const BADGE_CATEGORIES: readonly BadgeCategoryDef[] = [
  // Release timing
  { id: "upcoming", labelKey: "badge.upcomingRelease", group: "release" },
  { id: "comingSoon", labelKey: "badge.comingSoon", group: "release" },
  { id: "inTheaters", labelKey: "badge.inTheaters", group: "release" },
  { id: "justAdded", labelKey: "badge.justAdded", group: "release" },
  { id: "new", labelKey: "badge.newMovie", group: "release" },
  // Chart rank
  { id: "rank", labelKey: "badge.trending", group: "rank" },
  // Episodes / seasons
  { id: "newSeason", labelKey: "badge.newSeason", group: "episodes" },
  { id: "nextEpisode", labelKey: "badge.nextEpisode", group: "episodes" },
  { id: "returningSeason", labelKey: "badge.returningSeason", group: "episodes" },
  { id: "weekly", labelKey: "badge.weekly", group: "episodes" },
  { id: "finalSeason", labelKey: "badge.finalSeason", group: "episodes" },
  { id: "newEpisode", labelKey: "badge.newEpisode", group: "episodes" },
  // Series status
  { id: "miniseries", labelKey: "badge.miniseries", group: "status" },
  { id: "onlyEpisodes", labelKey: "badge.onlyEpisodes", group: "status" },
  { id: "seriesEnded", labelKey: "badge.seriesEnded", group: "status" },
  { id: "bingeWorthy", labelKey: "badge.bingeWorthy", group: "status" },
  { id: "returning", labelKey: "badge.returning", group: "status" },
  // Acclaim
  { id: "awardWinner", labelKey: "badge.winner", group: "acclaim" },
  { id: "nomination", labelKey: "badge.nominee", group: "acclaim" },
  { id: "imdbRank", labelKey: "badge.imdbRank", group: "acclaim" },
  { id: "absoluteCinema", labelKey: "badge.absoluteCinema", group: "acclaim" },
  { id: "certifiedFresh", labelKey: "badge.certifiedFresh", group: "acclaim" },
  { id: "verifiedHot", labelKey: "badge.verifiedHot", group: "acclaim" },
  { id: "mustSee", labelKey: "badge.mustSee", group: "acclaim" },
  { id: "hiddenGem", labelKey: "badge.hiddenGem", group: "acclaim" },
  { id: "cultClassic", labelKey: "badge.cultClassic", group: "acclaim" },
  // Story / identity
  { id: "trueStory", labelKey: "badge.trueStory", group: "story" },
  { id: "basedOnBook", labelKey: "badge.basedOnBook", group: "story" },
  { id: "subgenre", labelKey: "ui.badgeCategorySubgenre", group: "story" },
  { id: "kdrama", labelKey: "ui.badgeCategoryKdrama", group: "story" },
  { id: "director", labelKey: "badge.director", group: "story" },
  { id: "studio", labelKey: "ui.badgeCategoryStudio", group: "story" },
  // Extra picks
  { id: "shortWatch", labelKey: "badge.shortWatch", group: "extra" },
  { id: "familyPick", labelKey: "badge.familyPick", group: "extra" },
  { id: "adult18", labelKey: "badge.adult18", group: "extra" },
] as const

export type BadgeCategoryId = (typeof BADGE_CATEGORIES)[number]["id"]

const CATEGORY_ID_SET: ReadonlySet<string> = new Set(BADGE_CATEGORIES.map((c) => c.id))

export const MAX_DISABLED_BADGE_CATEGORIES = 64

/** Keep known IDs only, dedupe, cap. Unknown IDs are dropped (fail-closed). */
export function sanitizeDisabledBadgeCategories(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== "string") continue
    const id = v.trim()
    if (!CATEGORY_ID_SET.has(id) || out.includes(id)) continue
    out.push(id)
    if (out.length >= MAX_DISABLED_BADGE_CATEGORIES) break
  }
  return out
}

export function isBadgeCategoryDisabled(
  id: string | null | undefined,
  disabled?: ReadonlySet<string> | readonly string[] | null,
): boolean {
  if (!id || !disabled) return false
  return Array.isArray(disabled) ? disabled.includes(id) : (disabled as ReadonlySet<string>).has(id)
}
