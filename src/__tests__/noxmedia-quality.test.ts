import fs from "node:fs/promises"
import path from "node:path"
import type { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { POST as pairRoute } from "@/app/api/noxmedia/pair/route"
import { POST as syncRoute } from "@/app/api/noxmedia/sync/route"
import { POST as pairingCodeRoute } from "@/app/api/noxmedia/pairing-code/route"
import { GET as statusRoute } from "@/app/api/noxmedia/status/route"
import { GET as detectRoute } from "@/app/api/noxmedia/detect/route"
import { POST as disconnectRoute } from "@/app/api/noxmedia/disconnect/route"
import {
  createPairingCode,
  detectQuality,
  disconnectNoxMedia,
  getNoxMediaStatus,
  mapFormatToBadge,
  mapResolutionToBadge,
  pairWithCode,
} from "@/lib/noxmedia-quality"

// Isolate the file store (KV env is unset in tests) in a temp dir.
const DATA_DIR = `${process.cwd()}/test-results/data-noxmedia-test`
vi.mock("@/lib/data-dir", () => ({
  DATA_DIR: `${process.cwd()}/test-results/data-noxmedia-test`,
}))

let uaCounter = 0
function headers(extra: Record<string, string> = {}): Record<string, string> {
  // Unique user-agent per request so per-client rate-limit buckets never
  // leak between tests (except the rate-limit test, which opts out).
  return {
    "content-type": "application/json",
    "user-agent": `noxmedia-test-${++uaCounter}`,
    "x-admin-token": "test-admin-token",
    ...extra,
  }
}

function post(url: string, body: unknown, extraHeaders: Record<string, string> = {}): NextRequest {
  return new Request(url, {
    method: "POST",
    headers: headers(extraHeaders),
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as unknown as NextRequest
}

function get(url: string, extraHeaders: Record<string, string> = {}): NextRequest {
  return new Request(url, { headers: headers(extraHeaders) }) as unknown as NextRequest
}

async function pairAndGetToken(): Promise<string> {
  const codeRes = await pairingCodeRoute(post("http://localhost:3000/api/noxmedia/pairing-code", {}))
  expect(codeRes.status).toBe(200)
  const { code } = await codeRes.json()
  const pairRes = await pairRoute(post("http://localhost:3000/api/noxmedia/pair", { code }))
  expect(pairRes.status).toBe(200)
  const { token } = await pairRes.json()
  expect(typeof token).toBe("string")
  expect(token.length).toBeGreaterThan(20)
  return token
}

const sampleTitles = [
  { tmdbId: 550, type: "movie", imdbId: "tt0137523", resolution: "4K", format: "DV+HDR10+", fileCount: 3 },
  { tmdbId: 1399, type: "tv", imdbId: "tt0944947", resolution: "1080p", format: "HDR", fileCount: 73 },
  { tmdbId: 603, type: "movie", resolution: "SD", format: "SDR", fileCount: 1 },
]

beforeEach(async () => {
  await fs.rm(DATA_DIR, { recursive: true, force: true })
  // Pairing-code/disconnect are fail-closed (requireAdminToken), so tests
  // run with an admin token configured and send it by default.
  process.env.ADMIN_TOKEN = "test-admin-token"
})

afterEach(() => {
  delete process.env.ADMIN_TOKEN
})

describe("badge mapping", () => {
  it("maps every synced resolution to an existing manualQuality value", () => {
    expect(mapResolutionToBadge("4K")).toBe("4k-black")
    expect(mapResolutionToBadge("1440p")).toBe("1440p-black")
    expect(mapResolutionToBadge("1080p")).toBe("1080p-black")
    expect(mapResolutionToBadge("720p")).toBe("720p-black")
    expect(mapResolutionToBadge("SD")).toBe("")
  })

  it("maps every synced format to an existing badgeFormat value", () => {
    expect(mapFormatToBadge("DV+HDR10+")).toBe("dolby-vision-hdr10-plus-black")
    expect(mapFormatToBadge("DV+HDR10")).toBe("dolby-vision-hdr10-black")
    expect(mapFormatToBadge("DV+HDR")).toBe("dolby-vision-hdr-black")
    expect(mapFormatToBadge("DV")).toBe("dolby-vision-black")
    expect(mapFormatToBadge("HDR10+")).toBe("HDR")
    expect(mapFormatToBadge("HDR")).toBe("HDR")
    expect(mapFormatToBadge("SDR")).toBe("")
  })
})

describe("pairing", () => {
  it("generates an NX-####-#### code and exchanges it once for a token", async () => {
    const codeRes = await pairingCodeRoute(post("http://localhost:3000/api/noxmedia/pairing-code", {}))
    expect(codeRes.status).toBe(200)
    const { code, expiresAt } = await codeRes.json()
    expect(code).toMatch(/^NX-\d{4}-\d{4}$/)
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now())

    const pairRes = await pairRoute(post("http://localhost:3000/api/noxmedia/pair", { code }))
    expect(pairRes.status).toBe(200)
    const { token } = await pairRes.json()
    expect(token).toBeTruthy()

    // Single-use: the same code cannot pair again.
    const again = await pairRoute(post("http://localhost:3000/api/noxmedia/pair", { code }))
    expect(again.status).toBe(400)

    // Neither the code nor the token is stored in plaintext.
    const raw = await fs.readFile(path.join(DATA_DIR, "noxmedia-quality.json"), "utf-8")
    expect(raw).not.toContain(code)
    expect(raw).not.toContain(token)
  })

  it("accepts code formatting variants from manual entry", async () => {
    const { code } = await createPairingCode()
    const digits = code.replace(/\D/g, "")
    const result = await pairWithCode(`${digits.slice(0, 4)}-${digits.slice(4)}`)
    expect(result.ok).toBe(true)
  })

  it("rejects wrong codes and invalidates the code after 10 failed attempts", async () => {
    const { code } = await createPairingCode()
    for (let i = 0; i < 10; i++) {
      const result = await pairWithCode("NX-0000-0000")
      // A random code could theoretically be 0000-0000; guard the loop.
      if (code === "NX-0000-0000") break
      expect(result.ok).toBe(false)
    }
    if (code !== "NX-0000-0000") {
      const after = await pairWithCode(code)
      expect(after.ok).toBe(false)
    }
  })

  it("returns 410 for an expired code", async () => {
    const { code } = await createPairingCode(Date.now() - 11 * 60 * 1000)
    const result = await pairWithCode(code)
    expect(result).toMatchObject({ ok: false, status: 410 })

    const res = await pairRoute(post("http://localhost:3000/api/noxmedia/pair", { code }))
    expect(res.status).toBe(400) // expired code was consumed by the check above
  })

  it("rate-limits pairing attempts per client", async () => {
    const fixedHeaders = { "content-type": "application/json", "user-agent": "noxmedia-rate-limit-probe" }
    let lastStatus = 0
    for (let i = 0; i < 11; i++) {
      const req = new Request("http://localhost:3000/api/noxmedia/pair", {
        method: "POST",
        headers: fixedHeaders,
        body: JSON.stringify({ code: "NX-1111-2222" }),
      }) as unknown as NextRequest
      lastStatus = (await pairRoute(req)).status
    }
    expect(lastStatus).toBe(429)
  })
})

describe("sync", () => {
  it("requires a valid Bearer token", async () => {
    const noToken = await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }))
    expect(noToken.status).toBe(401)

    await pairAndGetToken()
    const wrong = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: "Bearer wrong-token" }),
    )
    expect(wrong.status).toBe(401)
  })

  it("stores a snapshot and reports the stored count", async () => {
    const token = await pairAndGetToken()
    const res = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ stored: 3 })

    const status = await getNoxMediaStatus()
    expect(status).toMatchObject({ connected: true, state: "connected", titleCount: 3 })
    expect(status.syncedAt).toBeTruthy()
  })

  it("dedupes by tmdbId+type and accepts imdbId: null", async () => {
    const token = await pairAndGetToken()
    const res = await syncRoute(
      post(
        "http://localhost:3000/api/noxmedia/sync",
        {
          titles: [
            { tmdbId: 550, type: "movie", imdbId: null, resolution: "720p", format: "SDR", fileCount: 1 },
            { tmdbId: 550, type: "movie", imdbId: "tt0137523", resolution: "4K", format: "DV", fileCount: 2 },
            { tmdbId: 550, type: "tv", resolution: "1080p", format: "HDR", fileCount: 5 },
          ],
        },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ stored: 2 })
    const detected = await detectQuality({ tmdbId: 550, type: "movie" })
    expect(detected.quality).toMatchObject({ resolution: "4K", format: "DV", fileCount: 2 })
  })

  it("drops unknown fields instead of storing them", async () => {
    const token = await pairAndGetToken()
    const res = await syncRoute(
      post(
        "http://localhost:3000/api/noxmedia/sync",
        {
          session: "must-never-be-stored",
          titles: [
            {
              tmdbId: 550,
              type: "movie",
              resolution: "4K",
              format: "DV",
              fileCount: 1,
              fileName: "must-never-be-stored.mkv",
              channel: "must-never-be-stored",
            },
          ],
        },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(res.status).toBe(200)
    const raw = await fs.readFile(path.join(DATA_DIR, "noxmedia-quality.json"), "utf-8")
    expect(raw).not.toContain("must-never-be-stored")
  })

  it("rejects invalid enum values and malformed titles", async () => {
    const token = await pairAndGetToken()
    const bad = await syncRoute(
      post(
        "http://localhost:3000/api/noxmedia/sync",
        { titles: [{ tmdbId: 550, type: "movie", resolution: "8K", format: "DV", fileCount: 1 }] },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(bad.status).toBe(400)
    expect((await getNoxMediaStatus()).lastError).toContain("resolution")

    // A malformed imdbId is dropped, not fatal, when tmdbId is present.
    const badImdb = await syncRoute(
      post(
        "http://localhost:3000/api/noxmedia/sync",
        { titles: [{ tmdbId: 550, type: "movie", imdbId: "not-an-imdb-id", resolution: "4K", format: "DV", fileCount: 1 }] },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(badImdb.status).toBe(200)
    expect(await badImdb.json()).toMatchObject({ stored: 1, skipped: 0 })

    // A later successful sync clears the recorded error.
    expect((await getNoxMediaStatus()).lastError).toBeNull()
  })

  it("accepts a payload exactly as NoxMedia builds it (IMDb-only titles included)", async () => {
    const token = await pairAndGetToken()
    // Fixture mirrors SpatialQuality.kt + SpatialPostersSync.kt: tmdbId is
    // omitted for IMDb-only titles, imdbId is lowercased, series majority
    // quality is precomputed, unknown scraped ids can appear.
    const res = await syncRoute(
      post(
        "http://localhost:3000/api/noxmedia/sync",
        {
          titles: [
            { tmdbId: 550, type: "movie", imdbId: "tt0137523", resolution: "4K", format: "DV+HDR10+", fileCount: 2 },
            { type: "tv", imdbId: "tt0944947", resolution: "1080p", format: "HDR", fileCount: 73 },
            { tmdbId: 114410, type: "tv", imdbId: "tt13647892", resolution: "1080p", format: "SDR", fileCount: 12 },
            { tmdbId: 603, type: "movie", imdbId: "603", resolution: "720p", format: "SDR", fileCount: 1 },
            { type: "movie", resolution: "4K", format: "DV", fileCount: 1 },
          ],
        },
        { authorization: `Bearer ${token}` },
      ),
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ stored: 4, skipped: 1 })
    const byImdb = await detectQuality({ imdbId: "tt0944947" })
    expect(byImdb.found).toBe(true)
    expect(byImdb.quality).toMatchObject({ resolution: "1080p", format: "HDR", fileCount: 73 })
    const status = await getNoxMediaStatus()
    expect(status.syncedAt).toBeTruthy()
    expect(status.stale).toBe(false)
    expect(status.lastError).toContain("skipped")
  })

  it("never-synced is not reported as stale", async () => {
    await pairAndGetToken()
    const status = await getNoxMediaStatus()
    expect(status.connected).toBe(true)
    expect(status.syncedAt).toBeNull()
    expect(status.stale).toBe(false)
  })

  it("rejects more than 5000 titles", async () => {
    const token = await pairAndGetToken()
    const titles = Array.from({ length: 5001 }, (_, i) => ({
      tmdbId: i + 1,
      type: "movie",
      resolution: "1080p",
      format: "SDR",
      fileCount: 1,
    }))
    const res = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", { titles }, { authorization: `Bearer ${token}` }),
    )
    expect(res.status).toBe(400)
  })

  it("rejects payloads over the size cap with 413", async () => {
    const token = await pairAndGetToken()
    const huge = JSON.stringify({ titles: [], padding: "x".repeat(1_100_000) })
    const res = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", huge, { authorization: `Bearer ${token}` }),
    )
    expect(res.status).toBe(413)
  })

  it("replaces the previous snapshot on the next sync", async () => {
    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))
    const res = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", { titles: [sampleTitles[0]] }, { authorization: `Bearer ${token}` }),
    )
    expect(await res.json()).toMatchObject({ stored: 1 })
    const gone = await detectQuality({ tmdbId: 1399, type: "tv" })
    expect(gone.found).toBe(false)
  })
})

describe("detect", () => {
  it("finds by tmdbId+type and returns mapped badge values", async () => {
    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))

    const res = await detectRoute(get("http://localhost:3000/api/noxmedia/detect?tmdbId=550&type=movie"))
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      connected: true,
      found: true,
      stale: false,
      quality: {
        resolution: "4K",
        format: "DV+HDR10+",
        fileCount: 3,
        manualQuality: "4k-black",
        badgeFormat: "dolby-vision-hdr10-plus-black",
      },
    })
  })

  it("falls back to imdbId and reports not-found titles", async () => {
    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))

    const byImdb = await detectQuality({ imdbId: "tt0944947" })
    expect(byImdb.found).toBe(true)
    expect(byImdb.quality).toMatchObject({ manualQuality: "1080p-black", badgeFormat: "HDR", fileCount: 73 })

    const missing = await detectQuality({ tmdbId: 999999, type: "movie" })
    expect(missing).toMatchObject({ connected: true, found: false, quality: null })
  })

  it("reports not-connected before pairing and stale after 7 days", async () => {
    const before = await detectQuality({ tmdbId: 550, type: "movie" })
    expect(before).toMatchObject({ connected: false, state: "not_connected", found: false })

    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))
    const later = Date.now() + 8 * 24 * 60 * 60 * 1000
    const staleStatus = await getNoxMediaStatus(later)
    expect(staleStatus).toMatchObject({ state: "stale", stale: true })
    const staleDetect = await detectQuality({ tmdbId: 550, type: "movie" }, later)
    expect(staleDetect).toMatchObject({ found: true, stale: true })
  })

  it("rejects detect requests without a usable identifier", async () => {
    const res = await detectRoute(get("http://localhost:3000/api/noxmedia/detect"))
    expect(res.status).toBe(400)
  })
})

describe("disconnect and PIN guard", () => {
  it("revokes the token immediately and stops serving detect", async () => {
    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))

    const res = await disconnectRoute(post("http://localhost:3000/api/noxmedia/disconnect", {}))
    expect(res.status).toBe(200)

    const syncAfter = await syncRoute(
      post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }),
    )
    expect(syncAfter.status).toBe(401)

    const detected = await detectQuality({ tmdbId: 550, type: "movie" })
    expect(detected).toMatchObject({ connected: false, found: false })

    // Data is retained by default but not served while disconnected.
    const status = await getNoxMediaStatus()
    expect(status).toMatchObject({ connected: false, titleCount: 3 })
  })

  it("clearData deletes the synced library", async () => {
    const token = await pairAndGetToken()
    await syncRoute(post("http://localhost:3000/api/noxmedia/sync", { titles: sampleTitles }, { authorization: `Bearer ${token}` }))
    await disconnectNoxMedia(true)
    const status = await getNoxMediaStatus()
    expect(status).toMatchObject({ connected: false, titleCount: 0, syncedAt: null })
  })

  it("settings/status/detect endpoints require admin auth when configured", async () => {
    const noAuth = { "x-admin-token": "" }
    expect((await statusRoute(get("http://localhost:3000/api/noxmedia/status", noAuth))).status).toBe(401)
    expect((await detectRoute(get("http://localhost:3000/api/noxmedia/detect?tmdbId=550&type=movie", noAuth))).status).toBe(401)
    expect((await pairingCodeRoute(post("http://localhost:3000/api/noxmedia/pairing-code", {}, noAuth))).status).toBe(401)
    expect((await disconnectRoute(post("http://localhost:3000/api/noxmedia/disconnect", {}, noAuth))).status).toBe(401)

    const ok = await statusRoute(
      get("http://localhost:3000/api/noxmedia/status", { "x-admin-token": "test-admin-token" }),
    )
    expect(ok.status).toBe(200)
    const body = await ok.json()
    expect(body).toMatchObject({ connected: false, state: "not_connected" })
    expect(JSON.stringify(body)).not.toContain("tokenHash")
    expect(JSON.stringify(body)).not.toContain("codeHash")
  })
})
