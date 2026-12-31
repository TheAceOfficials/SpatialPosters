import type { Mapping } from "./types"
import { posterUrl } from "./utils"

/**
 * Poster preview source for search surfaces (live dropdown + results grid).
 *
 * Titles with a saved mapping must preview the user's set poster, not the
 * default TMDB poster: use the SpatialPosters rendered poster URL with the
 * UI language — the same URL the catalog/meta serves, which applies the
 * saved mapping + defaults server side and redirects to the cached storage
 * image for that language. The stored mapping imgbbUrl is NOT used: it is
 * whichever language variant rendered last and can show wrong-language
 * badges. Only mapped titles hit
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
  /** Badge/UI language; defaults to the current UI language. */
  lang?: string | null
  /** TMDB image size for the unmapped fallback. */
  tmdbSize?: string
}): string | null {
  const { mapping, mediaType, id, posterPath, tmdbKey, tmdbSize = "w342", lang } = params
  if (mapping) {
    const qs = new URLSearchParams({ lang: lang || "en" })
    if (tmdbKey) qs.set("api_key", tmdbKey)
    return `/api/poster/${mediaType}/${id}?${qs.toString()}`
  }
  return posterPath ? posterUrl(posterPath, tmdbSize) : null
}
