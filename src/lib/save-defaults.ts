import type { SpatialCtx } from "@/lib/context"
import type { PosterEditorCtx } from "@/lib/contexts/PosterEditorContext"

function safeSetItem(key: string, val: string) {
  try { localStorage.setItem(key, val) } catch { /* localStorage non disponibile */ }
}

export interface SaveDefaultsResult {
  ok: boolean
  /** HTTP status of the server sync, or null on network failure. */
  status: number | null
}

export function saveDefaults(p: { selected: SpatialCtx["selected"]; mappingsMap: SpatialCtx["mappingsMap"] }, ed: PosterEditorCtx): Promise<boolean> {
  return saveDefaultsDetailed(p, ed).then((r) => r.ok)
}

export function saveDefaultsDetailed(p: { selected: SpatialCtx["selected"]; mappingsMap: SpatialCtx["mappingsMap"] }, ed: PosterEditorCtx): Promise<SaveDefaultsResult> {
  const d = {
    globalBadges: ed.defaultGlobalBadges,
    rankingBadges: ed.defaultRankingBadges,
    badgeGenre: ed.defaultBadgeGenre,
    badgeYear: ed.defaultBadgeYear,
    badgeRating: ed.defaultBadgeRating,
    manualQuality: ed.defaultManualQuality,
    ratingSources: ed.defaultRatingSources,
    badgeStyle: ed.defaultBadgeStyle,
    rankingBadgeStyle: ed.defaultRankingBadgeStyle,
    blurEnabled: ed.defaultBlurEnabled,
    blurIntensity: ed.defaultBlurIntensity,
    blurFade: ed.defaultBlurFade,
    blurDarkness: ed.defaultBlurDarkness,
    gradientHeight: ed.defaultGradientHeight,
    autoRotateClean: ed.defaultAutoRotateClean,
    defaultLogoFitEnabled: ed.defaultLogoFitEnabled,
    smartLogoPlacement: ed.defaultSmartLogoPlacement,
    defaultNetworkLogo: ed.defaultNetworkLogo,
    defaultRibbonSide: ed.defaultRibbonSide,
    defaultEpisodeMetadataSource: ed.defaultEpisodeMetadataSource,
    region: ed.defaultRegion,
    disabledBadgeCategories: ed.defaultDisabledBadgeCategories,
    networkLogo: ed.defaultNetworkLogo,
    ribbonSide: ed.defaultRibbonSide,
    episodeMetadataSource: ed.defaultEpisodeMetadataSource,
  }
  safeSetItem("badgeDefaults", JSON.stringify(d))
  // credentials: "same-origin" so the PIN session cookie always rides along;
  // without it a locked instance answers 401 and the defaults never persist.
  const syncPromise: Promise<SaveDefaultsResult> = fetch("/api/defaults", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) })
    .then((res) => {
      if (res.ok) return { ok: true, status: res.status }
      // 401 (admin fail-closed) / 403 origin / 5xx: il localStorage è salvato ma
      // i default D'ISTANZA no — e su Stremio i poster dei cataloghi usano quelli.
      // Ritorna false così il chiamante può avvisare l'utente del desync.
      console.warn(`[defaults] Failed to sync server defaults: HTTP ${res.status}`)
      return { ok: false, status: res.status }
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      console.warn(`[defaults] Failed to sync server defaults: ${message}`)
      return { ok: false, status: null }
    })
  const key = p.selected ? `${p.selected.media_type}:${p.selected.id}` : null
  const mapping = key ? p.mappingsMap.get(key) : undefined
  if (!mapping?.badgeStyle) ed.setBadgeStyle(d.badgeStyle)
  if (!mapping?.rankingBadgeStyle) ed.setRankingBadgeStyle(d.rankingBadgeStyle)
  ed.setGlobalBadges(d.globalBadges)
  ed.setRankingBadges(d.rankingBadges)
  ed.setBadgeGenre(d.badgeGenre)
  ed.setBadgeYear(d.badgeYear)
  ed.setBadgeRating(d.badgeRating)
  ed.setManualQuality(d.manualQuality)
  ed.setNetworkLogo(d.networkLogo)
  ed.setRibbonSide(d.ribbonSide)
  ed.setBlurEnabled(d.blurEnabled)
  ed.setBlurIntensity(d.blurIntensity)
  ed.setBlurFade(d.blurFade)
  ed.setBlurDarkness(d.blurDarkness)
  ed.setGradientHeight(d.gradientHeight)
  return syncPromise
}
