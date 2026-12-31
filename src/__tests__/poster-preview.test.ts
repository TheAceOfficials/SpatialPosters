import { describe, it, expect } from "vitest"
import { resolvePosterPreviewSrc } from "@/lib/poster-preview"

describe("resolvePosterPreviewSrc", () => {
  it("shows the rendered poster in UI language for a mapped title, not the stored cloud image (badge locale bug)", () => {
    expect(resolvePosterPreviewSrc({
      mapping: { imgbbUrl: "https://i.ibb.co/red-batman.jpg" },
      mediaType: "movie", id: 414906, posterPath: "/orange.jpg", lang: "en",
    })).toBe("/api/poster/movie/414906?lang=en")
    expect(resolvePosterPreviewSrc({
      mapping: { imgbbUrl: "https://i.ibb.co/red-batman.jpg" },
      mediaType: "movie", id: 414906, posterPath: "/orange.jpg", lang: "it",
    })).toBe("/api/poster/movie/414906?lang=it")
  })

  it("defaults to English when no language is passed", () => {
    expect(resolvePosterPreviewSrc({
      mapping: { imgbbUrl: null },
      mediaType: "tv", id: 94997, posterPath: "/x.jpg",
    })).toBe("/api/poster/tv/94997?lang=en")
  })

  it("falls back to the TMDB poster when unmapped", () => {
    expect(resolvePosterPreviewSrc({
      mapping: undefined,
      mediaType: "movie", id: 1, posterPath: "/p.jpg", tmdbSize: "w92",
    })).toBe("https://image.tmdb.org/t/p/w92/p.jpg")
    expect(resolvePosterPreviewSrc({
      mapping: null, mediaType: "movie", id: 1, posterPath: null,
    })).toBeNull()
  })
})
