"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { usePSelector } from "@/lib/context"
import { useT } from "@/lib/contexts/TranslationContext"
import { toSearchResult, type SearchResult } from "@/lib/types"

interface ShowcaseCard {
  key: string
  title: string
  subline: string
  chip: string
  url: string
  item: SearchResult
}

// Curated showcase set, deterministic on purpose: the landing must always
// look premium, never whatever random titles happen to trend today.
// Posters come from the same rendered-poster endpoint as the catalogs
// (clean artwork + colored trend badge) and hit the CDN/ImageKit cache.
// No api_key is appended: the server key renders these, so a plain <img>
// is enough and nothing secret reaches the DOM.
const CURATED: {
  id: number
  type: "movie" | "tv"
  title: string
  subline: string
  chip: string
  rank: number
}[] = [
  { id: 414906, type: "movie", title: "The Batman", subline: "Dark, clean, logo-first", chip: "IMDb #42", rank: 42 },
  { id: 37854, type: "tv", title: "One Piece", subline: "#3 Anime this week", chip: "#3 Anime", rank: 3 },
  { id: 693134, type: "movie", title: "Dune: Part Two", subline: "Epic artwork, zero clutter", chip: "#18 Film", rank: 18 },
  { id: 127532, type: "tv", title: "Solo Leveling", subline: "Anime, dressed properly", chip: "#16 Anime", rank: 16 },
  { id: 95479, type: "tv", title: "Jujutsu Kaisen", subline: "Trend badge, muted tone", chip: "#4 Anime", rank: 4 },
  { id: 66732, type: "tv", title: "Stranger Things", subline: "Binge-Worthy pick", chip: "Binge-Worthy", rank: 2 },
  { id: 95557, type: "tv", title: "Invincible", subline: "New season energy", chip: "#5 Series", rank: 5 },
]

function CardPoster({ url, title, eager }: { url: string; title: string; eager: boolean }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    // Never a blank/black card: gradient + title fallback.
    return (
      <span className="landing-card-fallback" aria-hidden="true">
        <span>{title}</span>
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- dynamic /api/poster artwork
    <img
      src={url}
      alt={title}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
    />
  )
}

/**
 * Home landing, scratch redesign (award-reference translation):
 * near-black panel, faint grid lines, micro-labels, one row of large
 * aligned cards (intro panel + curated posters, peek edge, snap scroll),
 * editorial text columns below. Cinematic landing, not a data feed —
 * the library lives on its own page.
 * Motion (emilkowalski/skills): ease-out only, UI motion <=300ms,
 * press scale 0.97, 45ms stagger, transform/opacity only (60fps),
 * disabled under prefers-reduced-motion.
 */
export function HomeLanding() {
  const mappingsMap = usePSelector((v) => v.mappingsMap)
  const navigateToPoster = usePSelector((v) => v.navigateToPoster)
  const { t, lang } = useT()

  const cards = useMemo<ShowcaseCard[]>(
    () =>
      CURATED.map((f) => {
        const saved = mappingsMap.get(`${f.type}:${f.id}`)
        return {
          key: `${f.type}-${f.id}`,
          title: f.title,
          subline: f.subline,
          chip: f.chip,
          item: toSearchResult({ id: f.id, media_type: f.type, title: f.title, name: f.title }),
          url:
            saved?.imgbbUrl ??
            `/api/poster/${f.type}/${f.id}?ranking=&rank=${f.rank}&rs=colored&tl=0&gradHeight=25&blur=30&bf=50&bd=40&logoFit=0&lang=${lang || "en"}`,
        }
      }),
    [lang, mappingsMap],
  )

  return (
    <section className="landing" aria-label="SpatialPosters">
      <div className="landing-gridlines" aria-hidden="true" />
      <div className="landing-glow" aria-hidden="true" />

      <div className="landing-head">
        <p className="landing-micro">
          <span className="landing-live-dot" aria-hidden="true" />
          {t("ui.landingMicro") || "Poster Studio"}
          <span className="landing-micro-sep" aria-hidden="true">—</span>
          <span className="landing-micro-dim">{t("ui.landingMicroDim") || "Trending now"}</span>
        </p>
        <p className="landing-micro landing-micro-right" aria-hidden="true">
          {t("ui.landingMicroRight") || "Clean artwork · Vector logos · Trend badges"}
        </p>
      </div>

      <div className="landing-row" role="list">
        {/* Intro panel — same card geometry as the posters */}
        <div className="landing-col landing-intro-col" role="listitem">
          <div className="landing-intro">
            <p className="landing-intro-kicker">
              <span aria-hidden="true">◎</span> {t("ui.landingKicker") || "Your Library"}
            </p>
            <h1 className="landing-title">
              {t("ui.arcTitleLead") || "Gather your posters"}{" "}
              {t("ui.arcTitleAccent") || "here"}
            </h1>
            <p className="landing-sub">
              {t("ui.arcSubtitle") || "One library. Every title, beautifully dressed."}
            </p>
            <div className="landing-intro-actions">
              <Link href="/myposters" className="landing-btn landing-btn-primary">
                {t("ui.arcLibraryCta") || "Open Library"}
              </Link>
              <Link href="/install" className="landing-btn landing-btn-ghost">
                {t("ui.install") || "Install"}
                <span aria-hidden="true">›</span>
              </Link>
            </div>
          </div>
          <div className="landing-caption">
            <p className="landing-caption-title">{t("ui.landingIntroCaption") || "Start with a title"}</p>
            <p className="landing-caption-sub">{t("ui.landingIntroCaptionSub") || "Search, dress it, sync everywhere"}</p>
          </div>
        </div>

        {cards.map((c, i) => (
          <div
            key={c.key}
            className="landing-col"
            role="listitem"
            style={{ "--landing-delay": `${(i + 1) * 45}ms` } as React.CSSProperties}
          >
            <button
              type="button"
              className="landing-card"
              aria-label={c.title}
              onClick={() => navigateToPoster(c.item)}
            >
              <CardPoster url={c.url} title={c.title} eager={i < 3} />
              <span className="landing-chip landing-chip-live">
                <span className="landing-live-dot" aria-hidden="true" />
                {t("ui.landingLive") || "Trending"}
              </span>
              <span className="landing-chip landing-chip-rank">{c.chip}</span>
            </button>
            <div className="landing-caption">
              <p className="landing-caption-title">{c.title}</p>
              <p className="landing-caption-sub">{c.subline}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="landing-editorial">
        <p>{t("ui.landingCol1") || "Clean posters with vector logos and muted trend badges, rendered in real time for your Stremio library."}</p>
        <p>{t("ui.landingCol2") || "Catalogs for trending, anime and your own lists — posters that stay in sync on every device."}</p>
        <p>{t("ui.landingCol3") || "Settings saved once, applied everywhere. No clutter, no genre walls — just the artwork."}</p>
      </div>
    </section>
  )
}
