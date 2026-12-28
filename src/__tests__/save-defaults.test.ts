import { afterEach, describe, expect, it, vi } from "vitest"
import { saveDefaultsDetailed } from "@/lib/save-defaults"
import type { PosterEditorCtx } from "@/lib/contexts/PosterEditorContext"

function editor(): PosterEditorCtx {
  const noop = () => {}
  return {
    defaultGlobalBadges: false, defaultRankingBadges: false,
    defaultBadgeGenre: false, defaultBadgeYear: false, defaultBadgeRating: false,
    defaultManualQuality: "", defaultRatingSources: ["imdb"],
    defaultBadgeStyle: "shadow", defaultRankingBadgeStyle: "default",
    defaultBlurEnabled: true, defaultBlurIntensity: 5, defaultBlurFade: 60,
    defaultBlurDarkness: 40, defaultGradientHeight: 30,
    defaultAutoRotateClean: false, defaultLogoFitEnabled: false,
    defaultNetworkLogo: true, defaultRibbonSide: "left",
    defaultEpisodeMetadataSource: "tmdb", defaultRegion: "IN",
    setBadgeStyle: noop, setRankingBadgeStyle: noop, setGlobalBadges: noop,
    setRankingBadges: noop, setBadgeGenre: noop, setBadgeYear: noop,
    setBadgeRating: noop, setManualQuality: noop, setNetworkLogo: noop,
    setRibbonSide: noop, setBlurEnabled: noop, setBlurIntensity: noop,
    setBlurFade: noop, setBlurDarkness: noop, setGradientHeight: noop,
  } as unknown as PosterEditorCtx
}

describe("saveDefaultsDetailed", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("reports 401 as failure (never success) and sends the PIN cookie", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}", { status: 401 }))
    vi.stubGlobal("fetch", fetchMock)
    vi.stubGlobal("localStorage", { setItem: vi.fn() })
    const result = await saveDefaultsDetailed(
      { selected: null, mappingsMap: new Map() } as never,
      editor(),
    )
    expect(result).toEqual({ ok: false, status: 401 })
    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect(init.credentials).toBe("same-origin")
    expect(JSON.parse(init.body as string).globalBadges).toBe(false)
  })

  it("reports success only when the server confirms", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })))
    vi.stubGlobal("localStorage", { setItem: vi.fn() })
    const result = await saveDefaultsDetailed(
      { selected: null, mappingsMap: new Map() } as never,
      editor(),
    )
    expect(result).toEqual({ ok: true, status: 200 })
  })
})
