import { describe, expect, it } from "vitest"
import { computeLogoBox, computeLogoLayout, computeLogoOffsetBounds } from "@/lib/logo-layout"

describe("logo layout", () => {
  it("keeps growing wide logos past the old 25 percent height cap", () => {
    const box = computeLogoBox({
      posterW: 1000,
      posterH: 1500,
      logoW: 1000,
      logoH: 500,
      logoScale: 100,
    })

    expect(box).toEqual({ width: 1000, height: 500 })
  })

  it("uses the same uncapped logo size for movement bounds", () => {
    const bounds = computeLogoOffsetBounds({
      posterW: 1000,
      posterH: 1500,
      logoW: 1000,
      logoH: 500,
      logoScale: 100,
      hasBadges: true,
    })

    expect(bounds.minX).toBe(0)
    expect(bounds.maxX).toBe(0)
    expect(bounds.minY).toBe(-810)
    expect(bounds.maxY).toBe(190)
  })

  it("raises the default logo when bottom badges are visible, clean posters unchanged", () => {
    const base = {
      posterW: 500,
      posterH: 750,
      logoW: 800,
      logoH: 300,
      logoScale: 75,
      logoOffsetX: 0,
      logoOffsetY: 0,
    }
    const withBadges = computeLogoLayout({ ...base, hasBadges: true })
    const clean = computeLogoLayout({ ...base, hasBadges: false })

    // Logo bottom edge at standard 500x750: badges 655, clean 695.
    expect(withBadges.top + withBadges.height).toBe(655)
    expect(clean.top + clean.height).toBe(695)
    // Genre badge box top is ~691 (750 - 40px badge - 19px center offset),
    // so the raised logo clears it by 36px instead of crowding the text.
    expect(691 - (withBadges.top + withBadges.height)).toBe(36)
  })

  it("keeps an explicit user logo offset relative to the raised default", () => {
    const layout = computeLogoLayout({
      posterW: 500,
      posterH: 750,
      logoW: 800,
      logoH: 300,
      logoScale: 75,
      logoOffsetX: 0,
      logoOffsetY: 20,
      hasBadges: true,
    })

    expect(layout.top + layout.height).toBe(675)
  })
})
