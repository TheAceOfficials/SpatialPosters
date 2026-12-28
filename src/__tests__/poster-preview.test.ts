import { describe, it, expect } from "vitest"
import { resolvePosterPreviewSrc } from "@/lib/poster-preview"

describe("resolvePosterPreviewSrc", () => {
  it("shows the saved cloud poster for a mapped title (search preview bug)", () => {
    expect(resolvePosterPreviewSrc({
      mapping: { imgbbUrl: "https://i.ibb.co/red-batman.jpg" },
      mediaType: "movie", id: 414906, posterPath: "/orange.jpg", tmdbKey: "k",
    })).toBe("https://i.ibb.co/red-batman.jpg")
  })

  it("uses the rendered poster URL for a mapped title without cloud image", () => {
    expect(resolvePosterPreviewSrc({
      mapping: { imgbbUrl: null },
      mediaType: "movie", id: 414906, posterPath: "/orange.jpg", tmdbKey: "k e y",
    })).toBe("/api/poster/movie/414906?api_key=k%20e%20y")
    expect(resolvePosterPreviewSrc({
      mapping: {},
      mediaType: "tv", id: 94997, posterPath: "/x.jpg",
    })).toBe("/api/poster/tv/94997")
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
