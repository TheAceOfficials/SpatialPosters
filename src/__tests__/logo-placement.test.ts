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
    // Skin tone band across the bottom 200px, dark clean above.
    const raw = makeRaw((_x, y) => (y > STD_H - 200 ? [210, 150, 110] : [18, 20, 28]))
    const offset = pickSmartLogoOffsetY(raw, logo)
    expect(offset).toBeLessThan(0)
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

  it("never places the logo into the genre badge zone", () => {
    const raw = makeRaw((_x, y) => (y < 620 ? [215, 155, 115] : [10, 10, 14]))
    const offset = pickSmartLogoOffsetY(raw, { ...logo, hasBadges: true })
    // Default with badges: bottom edge 655; +25 would cross it, so the
    // picker must not choose the downward candidate.
    expect(offset).not.toBe(25)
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
