import { describe, expect, it } from "vitest"
import { pickSmartLogoOffsetY, scoreLogoZone } from "@/lib/logo-placement"
import { computeLogoBox } from "@/lib/logo-layout"
import { STD_W, STD_H, type RgbData } from "@/lib/image-utils"

function makeRaw(fill: (x: number, y: number) => [number, number, number]): RgbData {
  const data = Buffer.alloc(STD_W * STD_H * 3)
  for (let y = 0; y < STD_H; y++) {
    for (let x = 0; x < STD_W; x++) {
      const [r, g, b] = fill(x, y)
      const i = (y * STD_W + x) * 3
      data[i] = r; data[i + 1] = g; data[i + 2] = b
    }
  }
  return { data, width: STD_W, height: STD_H }
}

const logo = { logoW: 800, logoH: 200, logoScale: 75, logoOffsetX: 0, hasBadges: false }

describe("smart logo placement", () => {
  it("moves the logo up when the default zone is skin (face) and above is clean", () => {
    // Strong skin/face overlap in the default zone, dark clean just above.
    const raw = makeRaw((_x, y) => (y > STD_H - 110 ? [210, 150, 110] : [18, 20, 28]))
    const offset = pickSmartLogoOffsetY(raw, logo)
    expect(offset).toBeLessThan(0)
    // Conservative cap: a small nudge only, never mid-poster.
    expect(offset).toBeGreaterThanOrEqual(-60)
  })

  it("keeps the default position when the bottom zone is already clean", () => {
    const raw = makeRaw(() => [16, 18, 26])
    expect(pickSmartLogoOffsetY(raw, logo)).toBe(0)
  })

  it("scores a skin zone below a clean dark zone", () => {
    const raw = makeRaw((_x, y) => (y > 500 ? [215, 155, 115] : [15, 17, 25]))
    const skin = scoreLogoZone(raw, { left: 60, top: 600, width: 380, height: 95 })
    const clean = scoreLogoZone(raw, { left: 60, top: 380, width: 380, height: 95 })
    expect(skin.skinRatio).toBeGreaterThan(0.8)
    expect(clean.score).toBeGreaterThan(skin.score)
  })

  it("stays at the default on warm/detailed scenery without strong face overlap (Dark-like)", () => {
    // Busy warm forest tones in the default zone, clean dark above: the
    // old scorer relocated for detail/darkness alone. Only ~10% of the
    // default zone reads as skin, below the strong-overlap threshold.
    const raw = makeRaw((x, y) => {
      if (y <= 560) return [14, 18, 26]
      return x % 10 === 0 ? [210, 150, 110] : [46 + (x % 5) * 10, 88, 58]
    })
    expect(pickSmartLogoOffsetY(raw, logo)).toBe(0)
  })

  it("stays at the default when a higher zone is merely cleaner (Tunnel-like)", () => {
    const raw = makeRaw((_x, y) => (y > 560 ? [96, 110, 128] : [24, 30, 44]))
    expect(pickSmartLogoOffsetY(raw, logo)).toBe(0)
  })

  it("is deterministic for identical input", () => {
    const raw = makeRaw((_x, y) => (y > STD_H - 110 ? [210, 150, 110] : [18, 20, 28]))
    const first = pickSmartLogoOffsetY(raw, logo)
    for (let i = 0; i < 5; i++) expect(pickSmartLogoOffsetY(raw, logo)).toBe(first)
  })

  it("never places the logo into the genre badge zone", () => {
    const raw = makeRaw((_x, y) => (y < 620 ? [215, 155, 115] : [10, 10, 14]))
    const offset = pickSmartLogoOffsetY(raw, { ...logo, hasBadges: true })
    // Candidates only nudge upward from the badge-clearing default.
    expect(offset).toBeLessThanOrEqual(0)
  })
})

describe("logo height cap", () => {
  it("caps squarish logo height at 25% of poster height", () => {
    const box = computeLogoBox({ posterW: 500, posterH: 750, logoW: 500, logoH: 500, logoScale: 75 })
    expect(box.height).toBeLessThanOrEqual(Math.round(750 * 0.25))
  })

  it("leaves wide logos unchanged", () => {
    const box = computeLogoBox({ posterW: 500, posterH: 750, logoW: 1000, logoH: 200, logoScale: 75 })
    expect(box).toEqual({ width: 375, height: 75 })
  })
})
