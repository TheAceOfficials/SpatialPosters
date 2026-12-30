"use client"

import { useEffect, useMemo, useRef, useState } from "react"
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

// Curated showcase set matching the approved Arc Orbit mockup, left to
// right. Deterministic on purpose: the landing must always look premium,
// never whatever random titles happen to trend today. Posters come from
// the same rendered-poster endpoint as the catalogs (clean artwork +
// colored trend badge), so URLs hit the existing CDN/ImageKit cache.
const CURATED: { id: number; type: "movie" | "tv"; title: string; rank: number }[] = [
  { id: 46260, type: "tv", title: "Naruto", rank: 4 },
  { id: 95479, type: "tv", title: "Jujutsu Kaisen", rank: 4 },
  { id: 37854, type: "tv", title: "One Piece", rank: 3 },
  { id: 414906, type: "movie", title: "The Batman", rank: 42 },
  { id: 693134, type: "movie", title: "Dune: Part Two", rank: 18 },
  { id: 127532, type: "tv", title: "Solo Leveling", rank: 16 },
  { id: 95557, type: "tv", title: "Invincible", rank: 5 },
  { id: 66732, type: "tv", title: "Stranger Things", rank: 2 },
  { id: 119051, type: "tv", title: "Wednesday", rank: 1 },
]

function OrbitPosterImg({ url, alt, eager }: { url: string; alt: string; eager: boolean }) {
  const tmdbKey = usePSelector((v) => v.tmdbKey)
  const src = useSecurePosterUrl(url, tmdbKey)
  const [failed, setFailed] = useState(false)
  if (failed || !src) {
    // Never a blank/black card: gradient + title fallback.
    return (
      <span className="arc-poster-fallback" aria-hidden="true">
        <span>{alt}</span>
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- dynamic /api/poster artwork
    <img
      src={src}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

/**
 * V3 "Arc Orbit" cinematic landing hero (approved mockup).
 * Nine curated posters orbit the headline on a slow, gentle drift.
 * Motion is transform/opacity only (60fps), pauses on hover and when
 * the tab is hidden, disabled under prefers-reduced-motion.
 */
export function HomeArcOrbit() {
  const router = usePSelector((v) => v.router)
  const tmdbKey = usePSelector((v) => v.tmdbKey)
  const mappingsMap = usePSelector((v) => v.mappingsMap)
  const navigateToPoster = usePSelector((v) => v.navigateToPoster)
  const { t, lang } = useT()
  const sectionRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const onVis = () => {
      sectionRef.current?.classList.toggle("arc-paused", document.hidden)
    }
    document.addEventListener("visibilitychange", onVis)
    return () => document.removeEventListener("visibilitychange", onVis)
  }, [])

  const slots = useMemo<OrbitSlot[]>(() => {
    const key = tmdbKey ? `&api_key=${encodeURIComponent(tmdbKey)}` : ""
    return CURATED.map((f) => {
      const saved = mappingsMap.get(`${f.type}:${f.id}`)
      return {
        key: `${f.type}-${f.id}`,
        alt: f.title,
        item: toSearchResult({ id: f.id, media_type: f.type, title: f.title, name: f.title }),
        url:
          saved?.imgbbUrl ??
          `/api/poster/${f.type}/${f.id}?ranking=&rank=${f.rank}&rs=colored&tl=0&gradHeight=25&blur=30&bf=50&bd=40&logoFit=0&lang=${lang || "en"}${key}`,
      }
    })
  }, [tmdbKey, lang, mappingsMap])

  return (
    <section ref={sectionRef} className="arc-orbit" aria-label="SpatialPosters">
      <div className="arc-glow" aria-hidden="true" />
      <div className="arc-stage">
        {slots.map((p, i) => {
          const angle = -72 + i * 18 // -72° … +72° across the top arc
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
        <h1 className="arc-title">
          {t("ui.arcTitleLead") || "Gather your posters"}{" "}
          <span className="arc-title-accent">{t("ui.arcTitleAccent") || "here"}</span>
        </h1>
        <p className="arc-sub">
          {t("ui.arcSubtitle") || "One library. Every title, beautifully dressed."}
        </p>
        <div className="arc-cta-row">
          <Link href="/myposters" className="arc-btn arc-btn-primary">
            {t("ui.arcLibraryCta") || "Open Library"}
          </Link>
        </div>
      </div>

      <footer className="arc-footer">
        <span>SpatialPosters</span>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => router.push("cataloghi")}>
          {t("ui.catalogs") || "Catalogs"}
        </button>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={() => router.push("search")}>
          {t("ui.editor") || "Editor"}
        </button>
        <span aria-hidden="true">·</span>
        <Link href="/settings">{t("ui.settings") || "Settings"}</Link>
      </footer>
    </section>
  )
}
