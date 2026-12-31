import { getRegionDef, isSupportedUiLang } from "./regions"

/**
 * Badge/poster language resolution.
 *
 * Priority: explicit `?lang=` request param > language of the resolved
 * region (query/config/server-defaults region) > English.
 *
 * Never use `mapping.language` here: that field is the language baked into
 * the chosen poster artwork (null for clean posters), not the user's UI
 * language. Falling back to Italian (the upstream default) made bare
 * /api/poster requests render Italian badges for English users.
 */
export function normalizePosterLang(input: string | null | undefined): string | null {
  if (!input) return null
  const base = input.trim().toLowerCase().split(/[-_]/)[0]
  return isSupportedUiLang(base) ? base : null
}

export function resolvePosterLang(input: {
  langParam?: string | null
  regionCode?: string | null
}): string {
  return (
    normalizePosterLang(input.langParam) ??
    getRegionDef(input.regionCode).lang2 ??
    "en"
  )
}
