import type { Mapping } from "./types"
import { posterUrl } from "./utils"

/**
 * Poster preview source for search surfaces (live dropdown + results grid).
 *
 * Titles with a saved mapping must preview the user's set poster, not the
 * default TMDB poster: prefer the stored cloud image (ImgBB) when present,
 * otherwise the SpatialPosters rendered poster URL — the same URL the
 * catalog/meta serves, which applies the saved mapping + defaults server
 * side and redirects to the cached storage image. Only mapped titles hit
 * /api/poster, and that response is CDN/storage cached, so typing in
 * search does not trigger fresh renders. Unmapped titles fall back to the
 * TMDB poster.
 */
export function resolvePosterPreviewSrc(params: {
  mapping?: Pick<Mapping, "imgbbUrl"> | null
  mediaType: "movie" | "tv"
  id: number
  posterPath?: string | null
  tmdbKey?: string | null
  /** TMDB image size for the unmapped fallback. */
  tmdbSize?: string
}): string | null {
  const { mapping, mediaType, id, posterPath, tmdbKey, tmdbSize = "w342" } = params
  if (mapping?.imgbbUrl) return mapping.imgbbUrl
  if (mapping) {
    return `/api/poster/${mediaType}/${id}${tmdbKey ? `?api_key=${encodeURIComponent(tmdbKey)}` : ""}`
  }
  return posterPath ? posterUrl(posterPath, tmdbSize) : null
}
