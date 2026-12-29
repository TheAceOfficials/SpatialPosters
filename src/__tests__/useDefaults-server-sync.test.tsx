/**
 * Regression: settings saved in the installed PWA did not show in the
 * browser (and vice versa). Each context has its own localStorage, and
 * the load merge spread local OVER server, so the stale local copy won
 * in the UI — and the next toggle PUT it back over the newer server
 * settings. Server defaults must be the source of truth on load and
 * on focus/visibility re-fetch.
 */
import { renderHook, act } from "@testing-library/react"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { useDefaults, mergeServerDefaults } from "@/lib/useDefaults"

// Stale browser copy: genre/year/rating ON, ranking style default.
const STALE_LOCAL = {
  badgeStyle: "shadow" as const, rankingBadgeStyle: "default" as const,
  defaultRankingBadgeStyle: "default" as const,
  blurEnabled: true, blurIntensity: 5, blurFade: 60, blurDarkness: 40,
  gradientHeight: 30, globalBadges: true, rankingBadges: true,
  badgeGenre: true, badgeYear: true, badgeRating: true,
  defaultBadgeGenre: true, defaultBadgeYear: true, defaultBadgeRating: true,
  manualQuality: "", badgeFormat: "local-only", ratingSources: [],
  autoRotateClean: false, disableCleanPosters: false,
  defaultLogoFitEnabled: true, networkLogo: true, ribbonSide: "left" as const,
  episodeMetadataSource: "tmdb" as const, region: "IN", disabledBadgeCategories: [],
}
// Newer server copy saved from the PWA: genre/year/rating OFF, colored.
const SERVER = {
  ...STALE_LOCAL, rankingBadgeStyle: "colored",
  badgeGenre: false, badgeYear: false, badgeRating: false,
  badgeFormat: undefined,
}

function createStorageStub() {
  const store = new Map<string, string>()
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => { store.clear() },
  }
}

describe("mergeServerDefaults", () => {
  it("server wins over stale local, including defaultX twins", () => {
    const merged = mergeServerDefaults(SERVER, STALE_LOCAL)
    expect(merged.badgeGenre).toBe(false)
    expect(merged.defaultBadgeGenre).toBe(false)
    expect(merged.rankingBadgeStyle).toBe("colored")
    expect(merged.defaultRankingBadgeStyle).toBe("colored")
  })
  it("local fills fields the server does not have; serverKeys stripped", () => {
    const merged = mergeServerDefaults({ badgeGenre: false, serverKeys: { tmdbKey: "x" } }, STALE_LOCAL)
    expect(merged.badgeGenre).toBe(false)
    expect(merged.badgeFormat).toBe("local-only")
    expect((merged as Record<string, unknown>).serverKeys).toBeUndefined()
  })
  it("empty server keeps local (never saved)", () => {
    expect(mergeServerDefaults({}, STALE_LOCAL).badgeGenre).toBe(true)
  })
})

describe("useDefaults server sync", () => {
  let storage: ReturnType<typeof createStorageStub>
  let serverData: Record<string, unknown>
  let putBodies: Record<string, unknown>[]

  beforeEach(() => {
    storage = createStorageStub()
    vi.stubGlobal("localStorage", storage)
    storage.setItem("badgeDefaults", JSON.stringify(STALE_LOCAL))
    serverData = { ...SERVER }
    putBodies = []
    vi.useFakeTimers()
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, init?: { method?: string; body?: string }) => {
      if (init?.method === "PUT") {
        putBodies.push(JSON.parse(init.body as string))
        return { ok: true, status: 200, json: async () => ({}) }
      }
      return { ok: true, status: 200, json: async () => serverData }
    }))
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

  it("on load the UI shows server settings, not the stale local copy", async () => {
    const { result } = renderHook(() => useDefaults())
    await act(async () => { await vi.advanceTimersByTimeAsync(1200) })
    expect(result.current.defaultBadgeGenre).toBe(false)
    expect(result.current.defaultBadgeYear).toBe(false)
    expect(result.current.defaultRankingBadgeStyle).toBe("colored")
    // local cache reconciled too, and no PUT clobbers the server on load
    expect(JSON.parse(storage.getItem("badgeDefaults")!).badgeGenre).toBe(false)
    expect(putBodies).toEqual([])
  })

  it("focus re-fetch picks up changes saved in another context", async () => {
    serverData = { ...STALE_LOCAL }
    const { result } = renderHook(() => useDefaults())
    await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
    expect(result.current.defaultBadgeGenre).toBe(true)
    // Other context (PWA) saves genre OFF on the server.
    serverData = { ...SERVER }
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(result.current.defaultBadgeGenre).toBe(false)
    expect(putBodies).toEqual([])
  })
})
