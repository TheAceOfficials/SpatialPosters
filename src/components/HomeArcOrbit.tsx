"use client"

import { useEffect, useMemo, useRef, type ReactNode } from "react"
import Link from "next/link"
import { usePSelector } from "@/lib/context"
import { useT } from "@/lib/contexts/TranslationContext"
import { toSearchResult, type SearchResult } from "@/lib/types"
import { useSecurePosterUrl } from "@/lib/useSecurePosterUrl"

interface OrbitSlot {
  key: string
  alt: string
  url: string
  item: SearchResult
}

// Static fallback arc (used until trending loads, or if charts are empty).
// Same rendered-poster endpoint as the catalogs, so URLs hit the existing
// CDN/ImageKit cache instead of causing a fresh render burst.
const FALLBACK: { id: number; type: "movie" | "tv"; title: string }[] = [
  { id: 278, type: "movie", title: "The Shawshank Redemption" },
  { id: 27205, type: "movie", title: "Inception" },
  { id: 44217, type: "tv", title: "Dark" },
  { id: 550, type: "movie", title: "Fight Club" },
  { id: 1396, type: "tv", title: "Breaking Bad" },
  { id: 603, type: "movie", title: "The Matrix" },
  { id: 157336, type: "movie", title: "Interstellar" },
  { id: 66732, type: "tv", title: "Stranger Things" },
  { id: 155, type: "movie", title: "The Dark Knight" },
]

function OrbitPosterImg({ url, alt, eager }: { url: string; alt: string; eager: boolean }) {
  const tmdbKey = usePSelector((v) => v.tmdbKey)
  const src = useSecurePosterUrl(url, tmdbKey)
  // eslint-disable-next-line @next/next/no-img-element -- dynamic /api/poster artwork
  return <img src={src ?? undefined} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} />
}

/**
 * V3 "Arc Orbit" cinematic landing hero.
 * Nine posters orbit the headline on a slow, gentle drift. Motion is
 * transform/opacity only (60fps), pauses on hover and when the tab is
 * hidden, and is disabled under prefers-reduced-motion (see globals.css).
 */
export function HomeArcOrbit({ children }: { children?: ReactNode }) {
  const router = usePSelector((v) => v.router)
  const tmdbKey = usePSelector((v) => v.tmdbKey)
  const trending = usePSelector((v) => v.trending)
  const titleOf = usePSelector((v) => v.titleOf)
  const mappingsMap = usePSelector((v) => v.mappingsMap)
  const navigateToPoster = usePSelector((v) => v.navigateToPoster)
  const { t, lang } = useT()
  const sectionRef = useRef<HTMLElement>(null)

  // Pause ambient animation while the tab is hidden (battery + smoothness).
  useEffect(() => {
    const onVis = () => {
      sectionRef.current?.classList.toggle("arc-paused", document.hidden)
    }
    document.addEventListener("visibilitychange", onVis)
    return () => document.removeEventListener("visibilitychange", onVis)
  }, [])

  const slots = useMemo<OrbitSlot[]>(() => {
    const key = tmdbKey ? `&api_key=${encodeURIComponent(tmdbKey)}` : ""
    const seen = new Set<string>()
    const picks: { item: SearchResult; rank?: number }[] = []
    for (const item of [...trending].sort((a, b) => a.rank - b.rank)) {
      const k = `${item.media_type}:${item.id}`
      if (seen.has(k)) continue
      seen.add(k)
      picks.push({ item, rank: item.rank })
      if (picks.length === 9) break
    }
    if (picks.length < 9) {
      return FALLBACK.map((f) => {
        const saved = mappingsMap.get(`${f.type}:${f.id}`)
        return {
          key: `${f.type}-${f.id}`,
          alt: f.title,
          item: toSearchResult({ id: f.id, media_type: f.type, title: f.title, name: f.title }),
          url: saved?.imgbbUrl ?? `/api/poster/${f.type}/${f.id}?tl=0&gradHeight=25&blur=30&bf=50&bd=40&logoFit=0&lang=${lang || "en"}${key}`,
        }
      })
    }
    return picks.map(({ item, rank }) => {
      const saved = mappingsMap.get(`${item.media_type}:${item.id}`)
      return {
        key: `${item.media_type}-${item.id}`,
        alt: titleOf(item),
        item,
        url:
          saved?.imgbbUrl ??
          `/api/poster/${item.media_type}/${item.id}?ranking=&rank=${rank}&rs=colored&tl=0&gradHeight=25&blur=30&bf=50&bd=40&logoFit=0&lang=${lang || "en"}${key}`,
      }
    })
  }, [trending, tmdbKey, titleOf, lang, mappingsMap])

  return (
    <section ref={sectionRef} className="arc-orbit" aria-label="SpatialPosters">
      <div className="arc-glow" aria-hidden="true" />
      <div className="arc-ring" aria-hidden="true" />
      <div className="arc-stage">
        {slots.map((p, i) => {
          const angle = -80 + i * 20 // -80° … +80° across the top arc
          return (
            <button
              key={p.key}
              type="button"
              className="arc-poster"
              style={
                {
                  "--arc-angle": `${angle}deg`,
                  "--arc-delay": `${i * 45}ms`,
                  "--arc-float-delay": `${i * 0.7}s`,
                } as React.CSSProperties
              }
              aria-label={p.alt}
              onClick={() => navigateToPoster(p.item)}
            >
              <span className="arc-poster-inner">
                <OrbitPosterImg url={p.url} alt={p.alt} eager={i >= 3 && i <= 5} />
              </span>
            </button>
          )
        })}
      </div>

      <div className="arc-copy">
        <span className="arc-kicker">
          <span className="arc-kicker-dot" aria-hidden="true" />
          {t("ui.heroKicker") || "Next-Gen Media Artwork Engine"}
        </span>
        <h1 className="arc-title">
          {t("ui.arcTitleLead") || "Posters,"}{" "}
          <span className="arc-title-accent">{t("ui.arcTitleAccent") || "perfected."}</span>
        </h1>
        <p className="arc-sub">
          {t("ui.arcSubtitle") ||
            "Clean artwork, vector logos and trend badges for your Stremio library — rendered in real time, synced everywhere."}
        </p>
        <div className="arc-cta-row">
          <Link href="/myposters" className="arc-btn arc-btn-primary">
            {t("ui.arcLibraryCta") || "Open Library"}
          </Link>
          <button type="button" className="arc-btn arc-btn-ghost" onClick={() => router.push("cataloghi")}>
            {t("ui.heroCatalogsCta") || "Browse catalogs"}
          </button>
        </div>
        {children && <div className="arc-search">{children}</div>}
      </div>
    </section>
  )
}
