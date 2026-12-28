import { afterEach, describe, expect, it, vi } from "vitest"

// Cold start with KV: the saved defaults live only in KV, so the sync getter
// returns empty defaults until the async warm-up lands. Request paths must
// await getServerDefaultsReady() or the first posters on a fresh instance
// render with badges ON even when the user saved them OFF.
const { kvGet } = vi.hoisted(() => ({ kvGet: vi.fn() }))
vi.mock("@vercel/kv", () => ({
  kv: { get: (...args: unknown[]) => kvGet(...args), set: vi.fn(async () => {}) },
}))

async function importDefaults() {
  vi.resetModules()
  process.env.KV_REST_API_URL = "https://kv.example.test"
  process.env.KV_REST_API_TOKEN = "test-token"
  return import("@/lib/server-defaults")
}

describe("server-defaults — cold start (KV)", () => {
  afterEach(() => {
    delete process.env.KV_REST_API_URL
    delete process.env.KV_REST_API_TOKEN
    kvGet.mockReset()
    vi.resetModules()
  })

  it("getServerDefaultsReady waits for the KV load and returns saved defaults", async () => {
    let resolveKv: (v: unknown) => void = () => {}
    kvGet.mockImplementation(() => new Promise((resolve) => { resolveKv = resolve }))
    const { getServerDefaults, getServerDefaultsReady } = await importDefaults()

    // Sync getter on a cold instance: saved defaults not loaded yet.
    expect(getServerDefaults().globalBadges).toBeUndefined()
    await vi.waitFor(() => expect(kvGet).toHaveBeenCalled())

    let settled = false
    const ready = getServerDefaultsReady().then((d) => { settled = true; return d })
    await Promise.resolve()
    expect(settled).toBe(false)

    resolveKv({ globalBadges: false, badgeGenre: false, badgeRating: false })
    const defaults = await ready
    expect(defaults.globalBadges).toBe(false)
    expect(defaults.badgeGenre).toBe(false)
    expect(defaults.badgeRating).toBe(false)
    // After warm-up the sync getter sees them too.
    expect(getServerDefaults().globalBadges).toBe(false)
  })

  it("a save during warm-up is not overwritten by the stale KV read", async () => {
    let resolveKv: (v: unknown) => void = () => {}
    kvGet.mockImplementation(() => new Promise((resolve) => { resolveKv = resolve }))
    const { getServerDefaultsReady, setServerDefaults } = await importDefaults()

    const ready = getServerDefaultsReady()
    await vi.waitFor(() => expect(kvGet).toHaveBeenCalled())
    await setServerDefaults({ globalBadges: false })
    resolveKv({ globalBadges: true })
    const defaults = await ready
    expect(defaults.globalBadges).toBe(false)
  })
})
