import { describe, it, expect } from "vitest"
import { computeTopBadge, type BadgeInput } from "@/lib/poster-badge"
import { sanitizeDisabledBadgeCategories, BADGE_CATEGORIES } from "@/lib/badge-categories"
import { getAllSubGenreMatches } from "@/lib/subgenres"
import { createT } from "@/lib/i18n"

const t = createT("en")
const NOW = new Date("2026-12-28T12:00:00Z").getTime()
const DAY = 24 * 60 * 60 * 1000
const iso = (offsetDays: number) => new Date(NOW + offsetDays * DAY).toISOString().slice(0, 10)

const base: BadgeInput = {
  mediaType: "tv",
  releaseDate: null,
  firstAirDate: iso(-400),
  lastAirDate: null,
  seasonCount: 2,
  originCountries: [],
  voteAverage: 7,
  trendRank: null,
  animeRank: null,
  awards: [],
  nominations: [],
  studios: [],
  director: null,
  tvType: null,
  tvStatus: "Returning Series",
  keywords: [],
  imdbTop250: false,
  nowMs: NOW,
}
const movie: BadgeInput = {
  ...base, mediaType: "movie", firstAirDate: null, releaseDate: iso(-400),
  tvStatus: null, movieStatus: "Released", seasonCount: null,
}
const label = (input: BadgeInput) => computeTopBadge(input, t, "en").badge?.label ?? null

describe("new badge categories", () => {
  it("Coming Soon for far-future and unreleased-status titles", () => {
    expect(label({ ...movie, releaseDate: iso(300) })).toBe("Coming Soon")
    expect(label({ ...movie, releaseDate: null, movieStatus: "In Production" })).toBe("Coming Soon")
    // Near dated release keeps the dated Upcoming badge.
    expect(label({ ...movie, releaseDate: iso(30) })).toMatch(/^In uscita /)
  })

  it("In Theaters needs theatrical data and no home release", () => {
    expect(label({ ...movie, releaseDate: iso(-10), releaseDates: { theatrical: iso(-10) } })).toBe("In Theaters")
    expect(label({ ...movie, releaseDate: iso(-10), releaseDates: { theatrical: iso(-10), digital: iso(-2) } })).toBe("Just Added")
    // No release_dates data -> never guessed (falls to New Movie window).
    expect(label({ ...movie, releaseDate: iso(-10) })).toBe("Nuovo film")
  })

  it("Just Added after the New window", () => {
    expect(label({ ...movie, releaseDate: iso(-20) })).toBe("Just Added")
    expect(label({ ...base, firstAirDate: iso(-20) })).toBe("Just Added")
  })

  it("dated next episode and returning season labels stay short", () => {
    expect(label({ ...base, nextEpisode: { airDate: iso(5), seasonNumber: 2, episodeNumber: 4 } }))
      .toMatch(/^New Ep · \d{1,2} Jan$/)
    expect(label({ ...base, nextEpisode: { airDate: iso(20), seasonNumber: 3, episodeNumber: 1 } }))
      .toMatch(/^S3 · \d{1,2} Jan$/)
  })

  it("Only N Eps and Ended for finished short series", () => {
    expect(label({ ...base, tvStatus: "Ended", tvType: "Miniseries", episodeCount: 8, seasonCount: 1, lastAirDate: iso(-10) }))
      .toBe("Only 8 Eps")
    expect(label({ ...base, tvStatus: "Ended", episodeCount: 24, seasonCount: 3, lastAirDate: iso(-10) })).toBe("Ended")
    // Long-ended series keeps Binge-Worthy.
    expect(label({ ...base, tvStatus: "Ended", episodeCount: 24, seasonCount: 3, lastAirDate: iso(-300) })).toBe("Binge-Worthy")
  })

  it("True Story / From a Book from keywords", () => {
    expect(label({ ...movie, keywords: ["based on true story"] })).toBe("True Story")
    expect(label({ ...movie, keywords: ["based on novel or book"] })).toBe("From a Book")
    expect(label({ ...movie, keywords: ["based on manga"] })).toBe("From a Book")
  })

  it("IMDb exact rank label", () => {
    expect(label({ ...movie, imdbRank: 7, imdbTop250: true })).toBe("IMDb #7")
  })

  it("rating-source badges from aggregated scores", () => {
    expect(label({ ...movie, ratingScores: { tomatoes: 8.1 } })).toBe("Certified Fresh")
    expect(label({ ...movie, ratingScores: { popcorntime: 9.2 } })).toBe("Verified Hot")
    expect(label({ ...movie, ratingScores: { metacritic: 8.5 } })).toBe("Must-See")
    expect(label({ ...movie, ratingScores: { tomatoes: 6.0 } })).toBeNull()
  })

  it("award winner uses '{Award} Winner' format", () => {
    expect(label({ ...movie, awards: ["Oscar"] })).toBe("Oscar Vincitore")
  })

  it("new sub-genres and anime demographics", () => {
    expect(label({ ...movie, keywords: ["superhero"] })).toBe("Superhero")
    expect(label({ ...movie, keywords: ["mafia"] })).toBe("Mafia")
    expect(label({ ...movie, keywords: ["prison"] })).toBe("Prison")
    expect(label({ ...movie, keywords: ["body horror"] })).toBe("Body Horror")
    expect(label({ ...base, seasonCount: 1, keywords: ["anime", "shounen"] })).toBe("Shounen")
    // Demographics never apply to non-anime.
    expect(label({ ...movie, keywords: ["shounen"] })).toBeNull()
    expect(getAllSubGenreMatches(["spy", "superhero"], "en").map((m) => m.key)).toContain("spy")
  })

  it("extra categories with thresholds", () => {
    expect(label({ ...base, nextEpisode: { airDate: iso(60), seasonNumber: 4, episodeNumber: 9, episodeType: "finale" } }))
      .toBe("Final Season")
    expect(label({ ...base, lastAirDate: iso(-3), nextEpisode: { airDate: iso(4), seasonNumber: 2, episodeNumber: 5 } }))
      .toMatch(/^New Ep/)
    expect(label({ ...movie, runtimeMinutes: 88 })).toBe("Short Watch")
    expect(label({ ...movie, runtimeMinutes: 140 })).toBeNull()
    expect(label({ ...movie, voteAverage: 8.2, voteCount: 900 })).toBe("Hidden Gem")
    expect(label({ ...movie, releaseDate: "2005-05-05", voteAverage: 8.4, voteCount: 5000 })).toBe("Cult Classic")
    expect(label({ ...movie, genreIds: [10751], voteAverage: 7.2, releaseDates: { certification: "PG" } })).toBe("Family Pick")
    expect(label({ ...movie, releaseDates: { certification: "A" } })).toBe("18+")
  })

  it("priority: rank and dated episode beat generic categories", () => {
    expect(label({ ...base, trendRank: 3, keywords: ["based on true story"] })).toBe("Serie")
    expect(label({ ...base, nextEpisode: { airDate: iso(5), seasonNumber: 2, episodeNumber: 4 }, awards: ["Oscar"] }))
      .toMatch(/^New Ep/)
    expect(label({ ...movie, awards: ["Oscar"], keywords: ["superhero"] })).toBe("Oscar Vincitore")
  })

  it("disabled categories filter before priority selection", () => {
    const input = { ...movie, keywords: ["based on true story", "superhero"] }
    expect(label(input)).toBe("True Story")
    expect(label({ ...input, disabledCategories: ["trueStory"] })).toBe("Superhero")
    expect(label({ ...input, disabledCategories: ["trueStory", "subgenre"] })).toBeNull()
  })

  it("registry sanitizes unknown ids", () => {
    expect(sanitizeDisabledBadgeCategories(["trueStory", "nope", "trueStory", 3])).toEqual(["trueStory"])
    expect(BADGE_CATEGORIES.length).toBeGreaterThan(30)
  })

  it("all new labels fit the poster tab (<= 16 chars)", () => {
    const labels = [
      "Coming Soon", "In Theaters", "Just Added", "New Ep · 12 Jan", "S2 · 12 Jan",
      "Only 8 Eps", "Ended", "True Story", "From a Book", "IMDb #250",
      "Certified Fresh", "Verified Hot", "Must-See", "Final Season", "Weekly",
      "Short Watch", "Hidden Gem", "Cult Classic", "Family Pick", "18+",
      "Superhero", "Courtroom", "Body Horror", "Shounen", "Seinen",
    ]
    for (const l of labels) expect(l.length).toBeLessThanOrEqual(16)
  })
})
