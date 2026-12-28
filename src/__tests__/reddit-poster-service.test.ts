import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  fetchRedditPosters,
  fetchRedditPostersWithStatus,
  hasTmdbTag,
  extractPostImages,
  postersFromListing,
  resetRedditTokenCache,
} from "@/lib/reddit-poster-service"

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response
}

function listing(children: unknown[]) {
  return { data: { children } }
}

const fightClubPost = {
  data: {
    id: "test1",
    title: "Fight Club (1999) [TMDB: 550]",
    url: "https://i.redd.it/test.jpg",
    author: "testuser",
    score: 150,
    link_flair_text: "Clean Poster",
    permalink: "/r/SpatialPosters/comments/test1/",
    post_hint: "image",
  },
}

describe("hasTmdbTag", () => {
  it("matches spacing/case/separator variants", () => {
    expect(hasTmdbTag("Fight Club [TMDB: 550]", "550")).toBe(true)
    expect(hasTmdbTag("Fight Club [TMDB:550]", "550")).toBe(true)
    expect(hasTmdbTag("Fight Club [ tmdb # 550 ]", "550")).toBe(true)
    expect(hasTmdbTag("Fight Club TMDB: 550", "550")).toBe(true)
  })
  it("does not match a longer id with the same prefix", () => {
    expect(hasTmdbTag("Other [TMDB: 5501]", "550")).toBe(false)
    expect(hasTmdbTag("Other TMDB: 5501", "550")).toBe(false)
  })
})

describe("extractPostImages", () => {
  it("decodes &amp; in preview URLs", () => {
    const urls = extractPostImages({
      preview: { images: [{ source: { url: "https://preview.redd.it/x.jpg?width=1080&amp;format=pjpg" } }] },
    } as never)
    expect(urls).toEqual(["https://preview.redd.it/x.jpg?width=1080&format=pjpg"])
  })
  it("returns every gallery image in gallery order", () => {
    const urls = extractPostImages({
      is_gallery: true,
      gallery_data: { items: [{ media_id: "b" }, { media_id: "a" }] },
      media_metadata: {
        a: { status: "valid", s: { u: "https://i.redd.it/a.jpg" } },
        b: { status: "valid", s: { u: "https://preview.redd.it/b.jpg?x=1&amp;y=2" } },
      },
    } as never)
    expect(urls).toEqual([
      "https://preview.redd.it/b.jpg?x=1&y=2",
      "https://i.redd.it/a.jpg",
    ])
  })
  it("ignores text posts", () => {
    expect(extractPostImages({ url: "https://www.reddit.com/r/x" } as never)).toEqual([])
  })
})

describe("postersFromListing", () => {
  it("parses image posts and skips untagged/text posts", () => {
    const posters = postersFromListing(
      [
        fightClubPost,
        { data: { id: "t2", title: "Text [TMDB: 550]", url: "https://reddit.com", author: "u2", score: 1 } },
        { data: { id: "t3", title: "Other [TMDB: 999]", url: "https://i.redd.it/o.jpg", author: "u3", score: 5 } },
      ],
      "550",
    )
    expect(posters).toHaveLength(1)
    expect(posters[0]).toMatchObject({
      id: "test1",
      url: "https://i.redd.it/test.jpg",
      flair: "Clean Poster",
      upvotes: 150,
    })
  })
})

describe("Reddit bridge fetch", () => {
  const savedEnv = { ...process.env }
  beforeEach(() => {
    delete process.env.REDDIT_CLIENT_ID
    delete process.env.REDDIT_CLIENT_SECRET
    resetRedditTokenCache()
  })
  afterEach(() => {
    process.env = { ...savedEnv }
    vi.restoreAllMocks()
  })

  it("returns empty gracefully and reports not_configured on 403 without credentials", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 403)) as unknown as typeof fetch
    const result = await fetchRedditPostersWithStatus("551", true, fetchImpl)
    expect(result.posters).toEqual([])
    expect(result.status).toBe("not_configured")
  })

  it("detects a fresh post from the new-posts scan when search has not indexed it", async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      String(url).includes("search.json")
        ? jsonResponse(listing([]))
        : jsonResponse(listing([fightClubPost])),
    ) as unknown as typeof fetch
    const result = await fetchRedditPostersWithStatus("550", true, fetchImpl)
    expect(result.status).toBe("ok")
    expect(result.posters).toHaveLength(1)
    expect(result.posters[0].url).toBe("https://i.redd.it/test.jpg")
  })

  it("retries on 429 honoring Retry-After, then succeeds", async () => {
    vi.useFakeTimers()
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls++
      if (calls === 1) return jsonResponse({}, 429, { "retry-after": "1" })
      return jsonResponse(listing([fightClubPost]))
    }) as unknown as typeof fetch
    const promise = fetchRedditPostersWithStatus("552", true, fetchImpl)
    await vi.advanceTimersByTimeAsync(1500)
    const result = await promise
    vi.useRealTimers()
    // 552 has no matching tag, but the fetch recovered: honest no_results.
    expect(result.status).toBe("no_results")
    expect(calls).toBeGreaterThanOrEqual(2)
  })

  it("uses OAuth when credentials are configured", async () => {
    process.env.REDDIT_CLIENT_ID = "cid"
    process.env.REDDIT_CLIENT_SECRET = "secret"
    const seen: string[] = []
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      seen.push(String(url))
      if (String(url).includes("access_token")) {
        return jsonResponse({ access_token: "tok", expires_in: 3600 })
      }
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok")
      return jsonResponse(listing([fightClubPost]))
    }) as unknown as typeof fetch
    const result = await fetchRedditPostersWithStatus("550", true, fetchImpl)
    expect(result.source).toBe("oauth")
    expect(result.posters).toHaveLength(1)
    expect(seen.some((u) => u.startsWith("https://oauth.reddit.com/"))).toBe(true)
  })

  it("does not cache failures: a later success is returned", async () => {
    const blocked = vi.fn(async () => jsonResponse({}, 403)) as unknown as typeof fetch
    const first = await fetchRedditPostersWithStatus("553", false, blocked)
    expect(first.status).toBe("not_configured")
    const post553 = {
      data: { ...fightClubPost.data, id: "p553", title: "X [TMDB: 553]" },
    }
    const ok = vi.fn(async () => jsonResponse(listing([post553]))) as unknown as typeof fetch
    const second = await fetchRedditPostersWithStatus("553", false, ok)
    expect(second.status).toBe("ok")
    expect(second.posters).toHaveLength(1)
  })

  it("fetchRedditPosters wrapper returns posters only", async () => {
    global.fetch = vi.fn(async () => jsonResponse(listing([fightClubPost]))) as never
    const posters = await fetchRedditPosters("550", true)
    expect(posters).toHaveLength(1)
    expect(posters[0].id).toBe("test1")
  })
})
