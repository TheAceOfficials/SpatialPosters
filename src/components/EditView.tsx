"use client"

import { useState, useRef, useEffect, useCallback, useMemo } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { usePSelector } from "@/lib/context"
import { useT } from "@/lib/contexts/TranslationContext"
import { usePosterEditor } from "@/lib/contexts/PosterEditorContext"
import { PosterOptions } from "@/components/PosterOptions"
import { LogoOptions } from "@/components/LogoOptions"
import { EditorPanel } from "@/components/EditorPanel"
import { buildPreviewUrl } from "@/lib/poster-url"
import { SearchBar } from "@/components/SearchBar"
import { PosterCarousel } from "@/components/PosterCarousel"
import { ScrollReveal } from "@/components/ScrollReveal"
import { HomeHero } from "@/components/HomeHero"
import { HomeFeaturesGrid } from "@/components/HomeFeaturesGrid"
import { CompatiblePlatforms } from "@/components/CompatiblePlatforms"
import { SavedPostersBundle } from "@/components/SavedPostersBundle"
import { AnimatedSpatialWord } from "@/components/AnimatedSpatialWord"
import { PosterPreview } from "@/components/PosterPreview"
import { PosterDepthEdge, PosterDepthSheen } from "@/components/PosterDepthGlow"
import { BadgeControls } from "@/components/BadgeControls"
import { TransformControls } from "@/components/TransformControls"
import { EpisodeGroupControls } from "@/components/EpisodeGroupControls"
import { JwRankBadge } from "@/components/JwRankBadge"
import { usePosterPreview } from "@/lib/usePosterPreview"
import { Check, Clock, ExternalLink, Save, Trash2, X, ChevronLeft } from "lucide-react"

export default function EditView() {
  const accentColor = usePSelector((v) => v.accentColor)
  const clearRecentSearches = usePSelector((v) => v.clearRecentSearches)
  const doSearch = usePSelector((v) => v.doSearch)
  const goHome = usePSelector((v) => v.goHome)
  const loadingImages = usePSelector((v) => v.loadingImages)
  const logos = usePSelector((v) => v.logos)
  const mappingsMap = usePSelector((v) => v.mappingsMap)
  const mdblistAnimeList = usePSelector((v) => v.mdblistAnimeList)
  const metaInfo = usePSelector((v) => v.metaInfo)
  const navigateToPoster = usePSelector((v) => v.navigateToPoster)
  const posterActivePath = usePSelector((v) => v.posterActivePath)
  const posters = usePSelector((v) => v.posters)
  const previewPoster = usePSelector((v) => v.previewPoster)
  const query = usePSelector((v) => v.query)
  const recentSearches = usePSelector((v) => v.recentSearches)
  const removeLogo = usePSelector((v) => v.removeLogo)
  const removeMapping = usePSelector((v) => v.removeMapping)
  const removeRecentSearch = usePSelector((v) => v.removeRecentSearch)
  const router = usePSelector((v) => v.router)
  const saveConfig = usePSelector((v) => v.saveConfig)
  const selected = usePSelector((v) => v.selected)
  const selectedLogo = usePSelector((v) => v.selectedLogo)
  const selectLogo = usePSelector((v) => v.selectLogo)
  const selectPoster = usePSelector((v) => v.selectPoster)
  const setPreviewId = usePSelector((v) => v.setPreviewId)
  const setPreviewPoster = usePSelector((v) => v.setPreviewPoster)
  const setQuery = usePSelector((v) => v.setQuery)
  const setSelected = usePSelector((v) => v.setSelected)
  const setSelectedLogo = usePSelector((v) => v.setSelectedLogo)
  const setSettingsOpen = usePSelector((v) => v.setSettingsOpen)
  const titleOf = usePSelector((v) => v.titleOf)
  const tmdbKey = usePSelector((v) => v.tmdbKey)
  const tvdbApiKey = usePSelector((v) => v.tvdbApiKey)
  const topEdgeColor = usePSelector((v) => v.topEdgeColor)
  const trendRank = usePSelector((v) => v.trendRank)
  const yearOf = usePSelector((v) => v.yearOf)
  const { t, lang } = useT()
  const ed = usePosterEditor()
  const [searchFocused, setSearchFocused] = useState(false)
  const [tvdbId, setTvdbId] = useState<number | null>(null)
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Fix L30: timer del "copied" ripulito su unmount (setState post-unmount).
  const urlCopiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [mobileTab, setMobileTab] = useState<"poster" | "logo" | "badge" | "transform" | "stagioni">("poster")
  const [mobilePreviewExpanded, setMobilePreviewExpanded] = useState(false)
  const [activeRightTab, setActiveRightTab] = useState<"logo" | "badge" | "transform" | "stagioni">("logo")
  const [activePosterTab, setActivePosterTab] = useState("clean")
  const [testUrl, setTestUrl] = useState<string | null>(null)
  const [urlCopied, setUrlCopied] = useState(false)

  // Quando si seleziona un nuovo titolo, mostra sempre prima i clean (iso_639_1 === null)
  useEffect(() => {
    if (selected?.id) setActivePosterTab("clean")
  }, [selected?.id])

  const { imageError, setImageError, previewLoading, loadProgress, imgSrc, retry } = usePosterPreview()

  const handleSave = useCallback(async () => {
    await saveConfig()
  }, [saveConfig])

  const handleTestUrl = useCallback(() => {
    if (!selected || !previewPoster) return
    const url = buildPreviewUrl({
      selected: selected,
      previewPoster: previewPoster,
      selectedLogo: selectedLogo,
      selectedBackdrop: ed.selectedBackdrop,
      logoScale: ed.logoScale,
      logoOffsetX: ed.logoOffsetX,
      logoOffsetY: ed.logoOffsetY,
      textLogoText: ed.textLogoText,
      backdropScale: ed.backdropScale,
      backdropOffsetX: ed.backdropOffsetX,
      backdropOffsetY: ed.backdropOffsetY,
      metaInfo: metaInfo,
      trendRank: trendRank,
      mdblistAnimeList: mdblistAnimeList,
      topEdgeColor: topEdgeColor,
      accentColor: accentColor,
      lang: lang,
      tmdbKey: tmdbKey,
    }, {
      globalBadges: ed.globalBadges,
      rankingBadges: ed.rankingBadges,
      badgeGenre: ed.badgeGenre,
      badgeYear: ed.badgeYear,
      badgeRating: ed.badgeRating,
      manualQuality: ed.manualQuality,
      ratingSources: ed.ratingSources,
      badgeStyle: ed.badgeStyle,
      rankingBadgeStyle: ed.rankingBadgeStyle,
      customBadge: ed.customBadge,
      gradientHeight: ed.gradientHeight,
      blurIntensity: ed.blurIntensity,
      blurFade: ed.blurFade,
      blurDarkness: ed.blurDarkness,
      blurEnabled: ed.blurEnabled,
      networkLogo: ed.networkLogo,
      ribbonSide: ed.ribbonSide,
    })
    if (!url) return
    setUrlCopied(false)
    setTestUrl(`${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}`)
  }, [selected, previewPoster, selectedLogo, ed, metaInfo, trendRank, mdblistAnimeList, topEdgeColor, accentColor, lang, tmdbKey])

  const searchBar = (
    <div className={selected ? "w-full max-w-lg relative z-[100] isolate" : "max-w-lg mx-auto relative z-[100] isolate mb-8"}>
      <SearchBar
        tmdbKey={tmdbKey}
        value={query}
        onChange={setQuery}
        onSearch={(q) => { setQuery(q); router.push("search"); doSearch(q) }}
        onSelectResult={(item) => navigateToPoster(item)}
        recentSearches={recentSearches}
        onClearRecentSearches={clearRecentSearches}
        onRemoveRecentSearch={removeRecentSearch}
        large
      />
    </div>
  )

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current)
      if (urlCopiedTimerRef.current) clearTimeout(urlCopiedTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "s" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        handleSave()
      }
    }
    window.addEventListener("keydown", fn)
    return () => window.removeEventListener("keydown", fn)
  }, [handleSave])

  // TVDB id per i dettagli titolo (usa TMDB external_ids via seasonTypes route con tmdbKey)
  // Campi primitivi estratti per il deps array: l'oggetto `selected` cambia
  // identità a ogni update del parent anche quando i campi rilevanti non
  // cambiano — dipendere dall'oggetto rifarebbe il fetch TVDB a ogni render.
  const selectedId = selected?.id
  const selectedImdbId = selected?.imdb_id
  const selectedMediaType = selected?.media_type
  useEffect(() => {
    if (selectedMediaType !== "tv" || !tvdbApiKey) {
      setTvdbId(null)
      return
    }
    let active = true
    const candidates = [selectedImdbId, String(selectedId)].filter(Boolean) as string[]
    const fetchTvdbId = async (cid: string) => {
      try {
        const res = await fetch(`/api/tvdb/${encodeURIComponent(cid)}/seasonTypes?tvdb_key=${encodeURIComponent(tvdbApiKey)}&tmdb_key=${encodeURIComponent(tmdbKey || "")}`, {
          headers: { "x-api-key": tvdbApiKey, "x-tmdb-key": tmdbKey || "" },
        })
        const d = await res.json().catch(() => ({}))
        if (d?.tvdbId && Number.isFinite(d.tvdbId)) return d.tvdbId as number
        // fallback: se non c'è tvdbId ma ci sono results, prova a inferire da cache? altrimenti null
        return null
      } catch { return null }
    }
    ;(async () => {
      for (const cid of candidates) {
        const id = await fetchTvdbId(cid)
        if (active && id) { setTvdbId(id); return }
      }
      if (active) setTvdbId(null)
    })()
    return () => { active = false }
  }, [selectedId, selectedImdbId, selectedMediaType, tvdbApiKey, tmdbKey])

  const cleanPoster = previewPoster?.iso_639_1 === null

  // Memoizzato: l'array entra nel deps array dell'effect sotto e non deve
  // cambiare identità a ogni render (react-hooks/exhaustive-deps).
  const rightTabs = useMemo(() => [
    { key: "logo", label: t("ui.logoSection") },
    { key: "badge", label: t("ui.badgeSection") },
    ...(selectedLogo ? [{ key: "transform", label: t("ui.transform") }] : []),
    ...(selected?.media_type === "tv" ? [{ key: "stagioni", label: t("ui.seasons") || "Stagioni" }] : []),
  ], [t, selectedLogo, selected?.media_type])

  useEffect(() => {
    if (!rightTabs.some((tab) => tab.key === activeRightTab)) {
      setActiveRightTab("logo")
    }
    // `rightTabs` è derivato da selectedLogo/selected?.media_type: dipendere
    // dall'array (ricreato a ogni render) è equivalente e idempotente — il
    // body non fa setState quando la tab attiva è ancora valida.
  }, [rightTabs, activeRightTab])

  return (
    <div>
      {selected && (
        <div className="flex flex-col items-center w-full">
          {/* Desktop Header */}
          <header className="hidden lg:flex w-full px-4 md:px-6 -mt-1 md:-mt-4 mb-3 flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- logo locale */}
            <img
              onClick={goHome}
              src="/SpatialPosters.png"
              alt="SpatialPosters"
              decoding="async"
              className="header-logo h-20 md:h-24 w-auto cursor-pointer hover:brightness-110 active:scale-95 transition-all duration-150 mb-1"
            />
            <p className="header-tagline text-xs md:text-sm text-zinc-400 flex items-center justify-center gap-1.5 flex-wrap font-medium">
              <span>Enhance your Poster Experience with</span>
              <AnimatedSpatialWord />
            </p>
          </header>

          {/* Mobile Top Bar: Back / Apple TV Style Title / Silver Quick Save */}
          <div className="flex lg:hidden items-center justify-between w-full px-2 mb-3 gap-2">
            <button
              type="button"
              onClick={() => { setSelected(null); setPreviewPoster(null); setSelectedLogo(null); setPreviewId(null) }}
              className="flex items-center gap-1 px-3 py-2 rounded-xl bg-surface/90 border border-white/10 text-xs font-semibold text-zinc-300 hover:text-white active:scale-95 transition-all shrink-0 cursor-pointer shadow-md"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{t("ui.back")}</span>
            </button>
            <div className="flex-1 min-w-0 text-center px-2 flex flex-col items-center justify-center">
              <h1 className="text-xs sm:text-sm font-extrabold tracking-tight text-white truncate max-w-full leading-tight">{titleOf(selected)}</h1>
              <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase mt-0.5 flex items-center justify-center gap-1.5">
                {yearOf(selected) && <span>{yearOf(selected)}</span>}
                <span>{selected.media_type === "movie" ? t("ui.movie") : t("ui.tvSeries")}</span>
              </p>
            </div>
            {previewPoster && (
              <button
                type="button"
                aria-label={t("ui.savePoster")}
                onClick={handleSave}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-primary text-xs font-bold active:scale-95 transition-all shrink-0 cursor-pointer shadow-md"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t("ui.save")}</span>
              </button>
            )}
          </div>

          {/* MOBILE ONLY: Always-Visible Live Preview Hero Container */}
          <div className="flex lg:hidden flex-col items-center w-full mb-3 px-1">
            <div
              className="relative w-full max-w-[210px] aspect-[2/3] max-h-[300px] rounded-2xl overflow-hidden border border-white/20 bg-zinc-950 shadow-2xl shadow-black/80 group cursor-pointer transition-all duration-300 hover:border-white/40"
              onClick={() => setMobilePreviewExpanded(true)}
              title={t("ui.previewLive")}
            >
              {/* Ambient Glow */}
              <div
                className="absolute -inset-4 rounded-3xl opacity-40 blur-2xl pointer-events-none transition-all duration-700 ease-out z-0"
                style={{
                  background: accentColor
                    ? `radial-gradient(circle at 50% 50%, ${accentColor}, transparent 70%)`
                    : "radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.15), transparent 70%)",
                }}
              />
              <div className="absolute inset-0 z-[1]">
                <PosterPreview
                  previewLoading={previewLoading}
                  loadProgress={loadProgress}
                  imageError={imageError}
                  setImageError={setImageError}
                  imgSrc={imgSrc}
                  onRetry={retry}
                />
              </div>
              <PosterDepthEdge edgeStrength={35} edgeCoverage={10} />
              <PosterDepthSheen sheenStrength={15} />

              {/* Expand badge overlay */}
              <div className="absolute bottom-2 right-2 z-20 px-2 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-white/20 text-[10px] font-semibold text-zinc-200 flex items-center gap-1 shadow-lg group-hover:bg-zinc-100 group-hover:text-zinc-950 transition-all">
                <ExternalLink className="w-3 h-3" />
                <span>{t("ui.preview")}</span>
              </div>
            </div>

            {/* Quick Actions under Live Preview */}
            <div className="flex items-center justify-center gap-2 mt-2.5">
              <button
                type="button"
                onClick={handleTestUrl}
                className="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] font-semibold text-zinc-300 hover:text-white hover:bg-white/10 flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
              >
                <ExternalLink className="w-3.5 h-3.5 text-zinc-300" />
                <span>{t("ui.testUrl")}</span>
              </button>
              {(() => {
                if (!selected) return null
                const key = `${selected.media_type}:${selected.id}`
                const hasMapping = mappingsMap.get(key)
                if (!hasMapping) return null
                return (
                  <button
                    type="button"
                    onClick={() => { removeMapping(hasMapping).catch((e) => console.error(e)); setSelected(null); setPreviewPoster(null); setSelectedLogo(null); setPreviewId(null) }}
                    className="px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20 text-[11px] font-semibold text-red-400 hover:bg-red-500/20 flex items-center gap-1.5 active:scale-95 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t("ui.remove")}</span>
                  </button>
                )
              })()}
            </div>
          </div>

          {/* MOBILE ONLY: Control Tabs Switcher */}
          <div className="flex lg:hidden items-center gap-1 overflow-x-auto scrollbar-none p-1 bg-surface/90 backdrop-blur-xl rounded-2xl border border-white/10 mb-3 w-full max-w-md mx-auto shadow-lg shadow-black/20 shrink-0 scroll-fade-mask">
            <button
              type="button"
              onClick={() => setMobileTab("poster")}
              className={`flex-1 min-w-[75px] py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 ${
                mobileTab === "poster"
                  ? "bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <span>{t("ui.posterSection")}</span>
              <span className="text-[10px] opacity-75 font-mono">({posters.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab("logo")}
              className={`flex-1 min-w-[65px] py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 ${
                mobileTab === "logo"
                  ? "bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <span>{t("ui.logoSection")}</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileTab("badge")}
              className={`flex-1 min-w-[65px] py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 ${
                mobileTab === "badge"
                  ? "bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <span>{t("ui.badgeSection")}</span>
            </button>

            {selectedLogo && (
              <button
                type="button"
                onClick={() => setMobileTab("transform")}
                className={`flex-1 min-w-[75px] py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 ${
                  mobileTab === "transform"
                    ? "bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                <span>{t("ui.transform")}</span>
              </button>
            )}

            {selected?.media_type === "tv" && (
              <button
                type="button"
                onClick={() => setMobileTab("stagioni")}
                className={`flex-1 min-w-[70px] py-2 px-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 ${
                  mobileTab === "stagioni"
                    ? "bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                    : "text-zinc-400 hover:text-zinc-100"
                }`}
              >
                <span>{t("ui.seasons") || "Seasons"}</span>
              </button>
            )}
          </div>

          {/* MOBILE ONLY: Active Control Tab Content Card */}
          <div className="block lg:hidden w-full bg-surface/80 backdrop-blur-xl border border-white/10 rounded-2xl p-3 shadow-xl mb-4">
            {mobileTab === "poster" && (
              <div>
                <h3 className="text-xs font-bold text-zinc-200 mb-2 flex items-center justify-between">
                  <span>{t("ui.posterAvailable")}</span>
                  <span className="text-[10px] font-mono text-muted px-2 py-0.5 rounded-md bg-white/5 border border-white/10">{posters.length}</span>
                </h3>
                {loadingImages ? (
                  <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-8 rounded-lg skeleton-shimmer" />)}</div>
                ) : (
                  <PosterOptions posters={posters} posterActivePath={posterActivePath} lang={lang} selectPoster={selectPoster} activeGroup={activePosterTab} onActiveGroupChange={setActivePosterTab} showTabs />
                )}
              </div>
            )}

            {mobileTab === "logo" && (
              <div>
                <LogoOptions logos={logos} selectedLogo={selectedLogo} lang={lang} selectLogo={selectLogo} removeLogo={removeLogo} disabled={!cleanPoster} />
                {!cleanPoster && <p className="text-xs text-zinc-500 text-center mt-2 px-1">{t("ui.logoHint")}</p>}
              </div>
            )}

            {mobileTab === "badge" && (
              <BadgeControls />
            )}

            {mobileTab === "transform" && (
              <TransformControls />
            )}

            {mobileTab === "stagioni" && (
              <EpisodeGroupControls />
            )}
          </div>

          {/* DESKTOP ONLY: 3-Column Workspace */}
          <div className="editor-workspace w-full px-2 sm:px-4 md:px-6 lg:px-4 xl:px-8 2xl:px-12 mx-auto max-w-[1600px] lg:h-[clamp(660px,calc(100dvh-260px),830px)] lg:min-h-0">

            {/* LEFT: Poster */}
            <div className="hidden lg:block h-full min-w-0">
              <EditorPanel className="animate-fade-scale-in-panel-left h-full" aria-label={`${selected?.title || ""} — Poster selection`} title={t("ui.posterAvailable")} headerRight={<span className="text-[10px] font-mono text-muted px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10 tabular-nums">{posters.length}</span>}>
                {loadingImages ? (
                  <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-8 rounded-lg skeleton-shimmer" />)}</div>
                ) : (
                  <PosterOptions posters={posters} posterActivePath={posterActivePath} lang={lang} selectPoster={selectPoster} activeGroup={activePosterTab} onActiveGroupChange={setActivePosterTab} showTabs />
                )}
              </EditorPanel>
            </div>

            {/* CENTER: Preview */}
            <div className="hidden lg:block h-full min-w-0">
              <EditorPanel className="animate-fade-scale-in h-full" title={<><span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1.5 align-middle shadow-[0_0_6px_rgba(52,211,153,0.7)]" aria-hidden="true" />{t("ui.previewLive")}</>} footer={
                previewPoster && selected ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {(() => {
                      if (!selected) return null
                      const key = `${selected.media_type}:${selected.id}`
                      const hasMapping = mappingsMap.get(key)
                      if (!hasMapping) return null
                      return (
                        <button type="button" aria-label={t("ui.remove")} onClick={() => { removeMapping(hasMapping).catch((e) => console.error("[spatialposters] Remove mapping failed:", e)); setSelected(null); setPreviewPoster(null); setSelectedLogo(null); setPreviewId(null) }} className="btn-danger min-h-[44px] px-4 rounded-xl text-xs">
                          <Trash2 className="w-4 h-4" />
                          {t("ui.remove")}
                        </button>
                      )
                    })()}
                    <button type="button" aria-label={t("ui.testUrl")} onClick={handleTestUrl} className="btn-secondary min-h-[44px] px-4 rounded-xl text-xs">
                      <ExternalLink className="w-4 h-4" />
                      {t("ui.testUrl")}
                    </button>
                    <button type="button" aria-label={t("ui.savePoster")} onClick={handleSave} className="btn-primary min-h-[44px] px-5 rounded-xl">
                      <Save className="w-4 h-4" />
                      {t("ui.savePoster")}
                    </button>
                  </div>
              ) : undefined}>
              <div className="flex flex-col items-center h-full min-h-0">
                <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                  <div className="editor-preview-fit relative">
                    <div className={`editor-stage editor-stage-fill isolate ${previewPoster?.file_path ? "editor-stage-glow" : ""}`}>
                      {/* NuvioDesktop-style depth edge */}
                      <PosterDepthEdge edgeStrength={40} edgeCoverage={10} />
                      {/* Accent Glow */}
                      <div
                        className="absolute -inset-8 rounded-3xl opacity-45 blur-3xl pointer-events-none transition-all duration-700 ease-out z-0"
                        style={{
                          background: accentColor
                            ? `radial-gradient(circle at 50% 50%, ${accentColor}, transparent 70%)`
                            : "radial-gradient(circle at 50% 50%, rgba(232, 93, 42, 0.40), transparent 70%)",
                        }}
                      />
                      <div className="absolute inset-0 z-[1]">
                        <PosterPreview
                          previewLoading={previewLoading}
                          loadProgress={loadProgress}
                          imageError={imageError}
                          setImageError={setImageError}
                          imgSrc={imgSrc}
                          onRetry={retry}
                        />
                      </div>
                      <PosterDepthSheen sheenStrength={20} />
                    </div>
                  </div>
                </div>

                <p className="text-[11px] text-zinc-500 text-center mt-3 shrink-0">{selectedLogo ? t("ui.logoSelected") : previewPoster?.iso_639_1 === null ? `${t("ui.clean")} ${t("ui.selected").toLowerCase()}` : previewPoster ? t("ui.logoHint") : t("ui.noPosterSelected")}</p>
              </div>
            </EditorPanel>
            </div>

            {/* RIGHT: Edit */}
            <div className="hidden lg:block h-full min-w-0">
              <EditorPanel className="animate-fade-scale-in-panel-right h-full" title={t("ui.customize")}>
                {selected && (
                  <div className="mb-3 pb-3 border-b border-white/[0.08]">
                    <h3 className="text-[10px] font-semibold text-muted uppercase tracking-wider mb-1.5">{t("ui.details")}</h3>
                    <p className="text-sm font-bold tracking-tight text-zinc-50 truncate">{titleOf(selected)}</p>
                    <p className="text-[11px] font-mono text-zinc-500 mt-1">{yearOf(selected)} · {selected.media_type === "movie" ? t("ui.movie") : t("ui.tvSeries")} · TMDB <a href={`https://www.themoviedb.org/${selected.media_type}/${selected.id}`} target="_blank" rel="noopener noreferrer" className="text-zinc-300 hover:text-white underline underline-offset-2">{selected.id}</a>{selected.imdb_id ? <> · IMDB <a href={`https://www.imdb.com/title/${selected.imdb_id}`} target="_blank" rel="noopener noreferrer" className="text-zinc-300 hover:text-white underline underline-offset-2">{selected.imdb_id}</a></> : ""}{tvdbId ? <> · TVDB <a href={`https://thetvdb.com/?tab=series&id=${tvdbId}`} target="_blank" rel="noopener noreferrer" className="text-zinc-300 hover:text-white underline underline-offset-2">{tvdbId}</a></> : ""}</p>

                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5 scroll-fade-mask mt-2">
                      {cleanPoster && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-muted uppercase tracking-wide shrink-0">{t("ui.clean")}</span>
                      )}
                      {(() => {
                        const key = `${selected.media_type}:${selected.id}`
                        if (!mappingsMap.get(key)) return null
                        return (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center gap-1 shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                            {t("ui.savedShort")}
                          </span>
                        )
                      })()}
                      <JwRankBadge tmdbId={selected.id} type={selected.media_type === "movie" ? "movie" : "tv"} regionCode={ed.defaultRegion} />
                    </div>
                  </div>
                )}

                {/* Relocated Customize Tabs (Desktop) */}
                <div className="flex items-center gap-1 p-1 bg-white/[0.04] border border-white/10 rounded-xl mb-3 shadow-inner shrink-0 w-full min-w-0 overflow-x-auto scrollbar-none scroll-fade-mask">
                  {rightTabs.map((tab) => (
                    <button
                      type="button"
                      key={tab.key}
                      onClick={() => setActiveRightTab(tab.key as typeof activeRightTab)}
                      className={`tab-chip h-auto min-h-[32px] flex-1 shrink-0 py-1.5 px-3 rounded-lg text-xs font-bold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                        activeRightTab === tab.key
                          ? "tab-chip-active bg-zinc-100 text-zinc-950 shadow-md shadow-white/10 border border-white/80"
                          : "text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      <span className="whitespace-nowrap">{tab.label}</span>
                    </button>
                  ))}
                </div>

                <div className="animate-tab-fade-in space-y-3">
                {activeRightTab === "logo" && <>
                  <LogoOptions logos={logos} selectedLogo={selectedLogo} lang={lang} selectLogo={selectLogo} removeLogo={removeLogo} disabled={!cleanPoster} />
                  {!cleanPoster && <p className="text-xs text-zinc-500 text-center mt-2 px-1">{t("ui.logoHint")}</p>}
                </>}
                {activeRightTab === "badge" && <BadgeControls />}
                {activeRightTab === "transform" && <TransformControls />}
                {activeRightTab === "stagioni" && <EpisodeGroupControls />}
                </div>

              </EditorPanel>
            </div>

          </div>
        </div>
      )}
      {!selected && (
        <div className="home-search-container mb-2">
          {searchBar}
        </div>
      )}
      {!selected && !tmdbKey && (
        <div className="max-w-md mx-auto mt-16 mb-16">
          <div className="glass-panel relative overflow-hidden p-8 flex flex-col items-center text-center animate-fade-scale-in-hero">
            <div className="welcome-accent" />
            <span className="hero-kicker mb-4">{t("ui.welcomePanelKicker")}</span>
            <div className="w-14 h-14 rounded-2xl bg-accent-orange/15 border border-accent-orange/20 flex items-center justify-center mb-5">
              <svg className="w-7 h-7 text-accent-orange" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <polygon points="9.5 8 15.5 12 9.5 16 9.5 8" fill="currentColor" stroke="none"/>
              </svg>
            </div>
            <h2 className="text-lg font-bold text-zinc-100 mb-2">{t("ui.welcomePanelTitle")}</h2>
            <p className="text-sm text-muted mb-6 leading-relaxed">{t("ui.noKey")}</p>
            <Link href="/settings" className="btn-primary px-5 py-2.5 text-sm">
              {t("ui.openSettings")}
            </Link>
            <div className="grid grid-cols-3 gap-3 mt-8 w-full">
              <div className="feature-card">
                <div className="feature-icon">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="feature-card-title">{t("ui.welcomeFeature1Title")}</span>
                  <span className="feature-card-desc">{t("ui.welcomeFeature1Desc")}</span>
                </div>
              </div>
              <div className="feature-card">
                <div className="feature-icon">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><polygon points="9.5 8 15.5 12 9.5 16 9.5 8" fill="currentColor" stroke="none"/></svg>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="feature-card-title">{t("ui.welcomeFeature2Title")}</span>
                  <span className="feature-card-desc">{t("ui.welcomeFeature2Desc")}</span>
                </div>
              </div>
              <div className="feature-card">
                <div className="feature-icon">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="feature-card-title">{t("ui.welcomeFeature3Title")}</span>
                  <span className="feature-card-desc">{t("ui.welcomeFeature3Desc")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {!selected && tmdbKey && (
        <>
          <ScrollReveal animation="fade-up" threshold={0.05}>
            <SavedPostersBundle />
          </ScrollReveal>

          <ScrollReveal animation="fade-up" threshold={0.05}>
            <CompatiblePlatforms />
          </ScrollReveal>
        </>
      )}

      {testUrl && createPortal(
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm overflow-y-auto animate-fade-scale-in" onClick={() => setTestUrl(null)}>
          <div className="max-w-md mx-auto px-4 py-8 min-h-full flex flex-col justify-center" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-zinc-50">{t("ui.testUrlTitle")}</h3>
              <button type="button" onClick={() => setTestUrl(null)} aria-label={t("ui.close")} className="w-9 h-9 flex items-center justify-center rounded-xl bg-surface2 hover:bg-zinc-700 text-muted hover:text-zinc-200 transition-all"><X className="w-5 h-5" /></button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-white/10 bg-surface shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- poster reale renderizzato dal server */}
              <img src={testUrl} alt={t("ui.testUrlTitle")} className="w-full" />
            </div>
            <div className="mt-4 flex items-center gap-2 bg-black/40 border border-white/10 rounded-xl px-3 py-2">
              <code className="flex-1 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-mono text-muted select-text">{testUrl}</code>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(testUrl)
                  setUrlCopied(true)
                  if (urlCopiedTimerRef.current) clearTimeout(urlCopiedTimerRef.current)
                  urlCopiedTimerRef.current = setTimeout(() => setUrlCopied(false), 2000)
                } catch { /* clipboard non disponibile */ }
              }} className="btn-secondary min-h-[44px] rounded-xl text-xs">{urlCopied ? t("ui.copied") : t("ui.copyPosterUrl")}</button>
              <button type="button" onClick={() => window.open(testUrl, "_blank")} className="btn-primary min-h-[44px] rounded-xl text-xs">{t("ui.openInNewTab")}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {mobilePreviewExpanded && createPortal(
        <div className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-fade-scale-in" onClick={() => setMobilePreviewExpanded(false)}>
          <button type="button" onClick={() => setMobilePreviewExpanded(false)} aria-label={t("ui.close")} className="absolute top-4 right-4 z-50 p-2.5 rounded-2xl bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-all">
            <X className="w-6 h-6" />
          </button>
          <div className="relative max-w-sm w-full aspect-[2/3] max-h-[82vh] rounded-3xl overflow-hidden border border-white/20 shadow-2xl bg-black" onClick={(e) => e.stopPropagation()}>
            <PosterPreview
              previewLoading={previewLoading}
              loadProgress={loadProgress}
              imageError={imageError}
              setImageError={setImageError}
              imgSrc={imgSrc}
              onRetry={retry}
            />
            <PosterDepthEdge edgeStrength={40} edgeCoverage={10} />
            <PosterDepthSheen sheenStrength={20} />
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
