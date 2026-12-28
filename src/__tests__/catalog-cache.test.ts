import { describe, expect, it } from "vitest"
import { NextRequest } from "next/server"
import { catalogResponse, isCatalogCacheable } from "@/lib/catalog-handler"

function req(url: string, headers?: Record<string, string>): NextRequest {
  return new NextRequest(url, headers ? { headers } : undefined)
}

const META = { id: "tmdb:550", type: "movie", name: "Fight Club", poster: "https://example.com/p.jpg" }

describe("catalog CDN cache", () => {
  it("allows CDN caching for anonymous catalog requests", () => {
    expect(isCatalogCacheable(req("https://example.com/catalog/movie/pictorium-trending.json"), null, null)).toBe(true)
    expect(isCatalogCacheable(req("https://example.com/catalog/movie/x.json?region=US&skip=100"), null, null)).toBe(true)
  })

  it("blocks CDN caching when user-specific params are present", () => {
    const base = "https://example.com/catalog/movie/x.json"
    expect(isCatalogCacheable(req(base), "user-uuid", null)).toBe(false)
    expect(isCatalogCacheable(req(base), null, "config-token")).toBe(false)
    expect(isCatalogCacheable(req(`${base}?u=user-uuid`), null, null)).toBe(false)
    expect(isCatalogCacheable(req(`${base}?config=token`), null, null)).toBe(false)
    expect(isCatalogCacheable(req(`${base}?c=token`), null, null)).toBe(false)
    expect(isCatalogCacheable(req(`${base}?api_key=secret`), null, null)).toBe(false)
    expect(isCatalogCacheable(req(`${base}?mdblist_key=secret`), null, null)).toBe(false)
    expect(isCatalogCacheable(req(base, { "x-api-key": "secret" }), null, null)).toBe(false)
  })

  it("sends s-maxage headers only for cacheable non-empty catalogs", () => {
    const cached = catalogResponse({ metas: [META] }, true)
    expect(cached.headers.get("Cache-Control")).toBe(
      "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
    )

    const privateRes = catalogResponse({ metas: [META] }, false)
    expect(privateRes.headers.get("Cache-Control")).toContain("no-cache")

    const empty = catalogResponse({ metas: [] }, true)
    expect(empty.headers.get("Cache-Control")).toContain("no-cache")
  })
})
