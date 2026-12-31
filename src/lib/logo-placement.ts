import { computeLogoLayout } from "./logo-layout"
import { STD_W, STD_H, clamp, luma, decodePosterRaw, sliceRgb, type RgbData } from "./image-utils"

/**
 * Face-aware logo placement: score several vertical logo positions on the
 * actual poster (skin-tone overlap, detail, variance, contrast) and pick
 * the cleanest, instead of always resting at the fixed bottom position
 * where the logo can land on a chin/face. Same skin-tone heuristic family
 * as poster-fit-score — no ML model, one 500x750 decode, result cached.
 */

export const SMART_LOGO_OFFSET_CANDIDATES = [0, -45, -90, -140, 25] as const

function isSkinTone(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (max / 255 < 0.15) return false
  const diff = max - min
  if (diff === 0 || diff / max < 0.12) return false
  let h: number
  if (max === r) h = ((g - b) / diff) * 60
  else if (max === g) h = ((b - r) / diff) * 60 + 120
  else h = ((r - g) / diff) * 60 + 240
  if (h < 0) h += 360
  return h < 55 || h > 335
}

export interface LogoZoneScore {
  score: number
  skinRatio: number
  detail: number
}

/** Score one logo zone: higher is cleaner. Skin (face) is penalized most. */
export function scoreLogoZone(raw: RgbData, box: { left: number; top: number; width: number; height: number }): LogoZoneScore {
  const zone = sliceRgb(raw, box.left, box.top, box.width, box.height)
  if (!zone || zone.width === 0 || zone.height === 0) return { score: 0, skinRatio: 0, detail: 1 }
  let skin = 0
  let sum = 0
  let edge = 0
  let edgeCount = 0
  const total = zone.width * zone.height
  for (let y = 0; y < zone.height; y++) {
    for (let x = 0; x < zone.width; x++) {
      const i = (y * zone.width + x) * 3
      const r = zone.data[i], g = zone.data[i + 1], b = zone.data[i + 2]
      if (isSkinTone(r, g, b)) skin++
      const l = luma(r, g, b)
      sum += l
      if (x + 1 < zone.width) { edge += Math.abs(l - luma(zone.data[i + 3], zone.data[i + 4], zone.data[i + 5])); edgeCount++ }
      if (y + 1 < zone.height) {
        const j = ((y + 1) * zone.width + x) * 3
        edge += Math.abs(l - luma(zone.data[j], zone.data[j + 1], zone.data[j + 2])); edgeCount++
      }
    }
  }
  const mean = sum / total
  let sq = 0
  for (let i = 0; i < zone.data.length; i += 3) {
    const d = luma(zone.data[i], zone.data[i + 1], zone.data[i + 2]) - mean
    sq += d * d
  }
  const stdDev = Math.sqrt(sq / total)
  const skinRatio = skin / total
  const detail = clamp((edgeCount ? edge / edgeCount : 0) / 60, 0, 1)
  const cleanliness = 1 - clamp(stdDev / 80, 0, 1)
  // Logos are usually light: a darker zone reads better. Mild weight so a
  // bright clean zone still beats a dark face.
  const darkness = 1 - mean / 255
  const score = cleanliness * 0.3 + (1 - detail) * 0.25 + darkness * 0.15 - skinRatio * 1.6
  return { score, skinRatio, detail }
}

export function pickSmartLogoOffsetY(
  raw: RgbData,
  input: { logoW: number; logoH: number; logoScale: number; logoOffsetX: number; hasBadges: boolean },
  candidates: readonly number[] = SMART_LOGO_OFFSET_CANDIDATES,
): number {
  const maxBottom = input.hasBadges ? 655 : 728
  let bestOffset = 0
  let bestScore = -Infinity
  for (const offsetY of candidates) {
    const layout = computeLogoLayout({
      posterW: STD_W, posterH: STD_H,
      logoW: input.logoW, logoH: input.logoH,
      logoScale: input.logoScale, logoOffsetX: input.logoOffsetX,
      logoOffsetY: offsetY, hasBadges: input.hasBadges,
    })
    if (layout.top < 90 || layout.top + layout.height > maxBottom) continue
    const { score } = scoreLogoZone(raw, layout)
    // Prefer staying near the default unless another zone is clearly cleaner.
    const adjusted = score - Math.abs(offsetY) / 900
    if (adjusted > bestScore) {
      bestScore = adjusted
      bestOffset = offsetY
    }
  }
  return bestOffset
}

// Placement cache: KV when configured (shared across instances), else memory.
const memoryCache = new Map<string, number>()
const useKv = !!process.env.KV_REST_API_URL && !!process.env.KV_REST_API_TOKEN

async function cacheRead(key: string): Promise<number | null> {
  const mem = memoryCache.get(key)
  if (mem !== undefined) return mem
  if (!useKv) return null
  try {
    const { kv } = await import("@vercel/kv")
    const raw = await kv.get<number>(key)
    if (typeof raw === "number") { memoryCache.set(key, raw); return raw }
  } catch { /* cache is best-effort */ }
  return null
}

async function cacheWrite(key: string, value: number): Promise<void> {
  if (memoryCache.size > 1000) memoryCache.clear()
  memoryCache.set(key, value)
  if (!useKv) return
  try {
    const { kv } = await import("@vercel/kv")
    await kv.set(key, value, { ex: 30 * 24 * 60 * 60 })
  } catch { /* cache is best-effort */ }
}

export async function chooseSmartLogoOffsetY(input: {
  posterBuf: Buffer
  logoW: number
  logoH: number
  logoScale: number
  logoOffsetX: number
  hasBadges: boolean
  cacheKey?: string | null
}): Promise<number> {
  const key = input.cacheKey ? `smart-logo:${input.cacheKey}:${input.logoScale}:${input.hasBadges ? 1 : 0}` : null
  if (key) {
    const cached = await cacheRead(key)
    if (cached !== null) return cached
  }
  const raw = await decodePosterRaw(input.posterBuf)
  const offset = pickSmartLogoOffsetY(raw, input)
  if (key) await cacheWrite(key, offset)
  return offset
}
