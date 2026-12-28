import { describe, expect, it } from "vitest"
import { buildStremioPosterUrl } from "@/lib/stremio-poster-url"
import { resolvePosterRenderConfig, type PosterRenderConfigInput } from "@/lib/poster-config"
import type { Mapping } from "@/lib/types"
import type { PictoriumUserConfig } from "@/lib/config-token"

const mapping = (partial: Partial<Mapping> = {}): Mapping => ({
  tmdbId: 42, mediaType: "movie", title: "T", posterPath: "/p.jpg",
  logoPath: null, originalPosterPath: null, language: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  showBadges: true, rankingBadges: true,
  badgeGenre: true, badgeYear: true, badgeRating: true,
  blurEnabled: true, blurIntensity: 9,
  ...partial,
})

const config = (partial: Partial<PictoriumUserConfig> = {}): PictoriumUserConfig => ({
  globalBadges: true, rankingBadges: true, badgeStyle: "shadow",
  rankingBadgeStyle: "default", blurEnabled: true, blurIntensity: 5,
  blurFade: 60, blurDarkness: 40, gradientHeight: 30, networkLogo: true,
  autoRotateClean: false, logoFitEnabled: false,
  badgeGenre: true, badgeYear: true, badgeRating: true,
  ...partial,
})

function renderInput(overrides: Partial<PosterRenderConfigInput> = {}): PosterRenderConfigInput {
  return {
    searchParams: new URLSearchParams(),
    mapping: mapping(),
    configOverride: config(),
    sd: {},
    hasQuery: true,
    showBadges: true,
    rankingBadges: true,
    animeRank: null, rankingResult: null, finalRank: null,
    ...overrides,
  }
}

describe("global badge toggles saved OFF are a master switch", () => {
  it("catalog/meta URL: server-defaults OFF wins over mapping and config-token values", () => {
    const url = buildStremioPosterUrl({
      origin: "http://localhost:3000",
      type: "movie",
      id: 42,
      // defaults = server defaults merged with an installed config token
      // that still has badges ON; serverDefaults = raw saved defaults.
      defaults: { globalBadges: true, rankingBadges: true, badgeGenre: true, badgeYear: true, badgeRating: true },
      serverDefaults: { globalBadges: false, rankingBadges: false, badgeGenre: false, badgeYear: false, badgeRating: false },
      mapping: mapping(),
    })
    expect(url.searchParams.get("badges")).toBe("0")
    expect(url.searchParams.get("ranking")).toBe("0")
    expect(url.searchParams.get("bg")).toBe("0")
    expect(url.searchParams.get("by")).toBe("0")
    expect(url.searchParams.get("br")).toBe("0")
  })

  it("catalog/meta URL: per-title mapping still wins when global toggles are ON", () => {
    const url = buildStremioPosterUrl({
      origin: "http://localhost:3000",
      type: "movie",
      id: 42,
      defaults: { globalBadges: true, badgeGenre: true },
      serverDefaults: { globalBadges: true, badgeGenre: true },
      mapping: mapping({ showBadges: false, badgeGenre: false }),
    })
    expect(url.searchParams.get("badges")).toBe("0")
    expect(url.searchParams.get("bg")).toBe("0")
  })

  it("poster config: server-defaults OFF wins over mapping and config token", () => {
    const cfg = resolvePosterRenderConfig(renderInput({
      sd: { globalBadges: false, rankingBadges: false, badgeGenre: false, badgeYear: false, badgeRating: false },
    }))
    expect(cfg.badgesEnabled).toBe(false)
    expect(cfg.rankingEnabled).toBe(false)
    expect(cfg.badgeGenre).toBe(false)
    expect(cfg.badgeYear).toBe(false)
    expect(cfg.badgeRating).toBe(false)
    // Non-badge per-title settings are untouched.
    expect(cfg.blurEnabled).toBe(true)
    expect(cfg.blurIntensity).toBe(9)
  })

  it("poster config: direct request without query/mapping/config follows saved defaults", () => {
    const cfg = resolvePosterRenderConfig(renderInput({
      mapping: null,
      configOverride: null,
      hasQuery: false,
      sd: { globalBadges: false, rankingBadges: false, badgeRating: false },
    }))
    expect(cfg.badgesEnabled).toBe(false)
    expect(cfg.rankingEnabled).toBe(false)
    expect(cfg.badgeRating).toBe(false)
  })

  it("poster config: explicit query flag still wins (editor preview)", () => {
    const cfg = resolvePosterRenderConfig(renderInput({
      searchParams: new URLSearchParams("badges=1&bg=1"),
      sd: { globalBadges: false, badgeGenre: false },
    }))
    expect(cfg.badgesEnabled).toBe(true)
    expect(cfg.badgeGenre).toBe(true)
  })
})
