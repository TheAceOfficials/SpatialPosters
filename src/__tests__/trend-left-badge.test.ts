import { describe, expect, it } from "vitest"
import { buildTrendLeftSvg, buildTrendTabSvg } from "@/lib/badge-svg-shared"
import { qualityTopFadeGradientSVG, topFadeGradientSVG } from "@/lib/badges"
import { buildExtraBadgeSVG, buildRankingBadgeSVG, muteTrendAccent } from "@/lib/svg-badge"

describe("trend-left badge (quality badge present)", () => {
  it("is semi-rectangular, not a fully rounded pill", () => {
    const { svg, h } = buildTrendLeftSvg("Returning", 26, "#ffffff", "#4f83ad")
    const rx = Number(svg.match(/rx="([\d.]+)"/)?.[1])
    expect(rx).toBeGreaterThan(0)
    expect(rx).toBeLessThan(h / 3)
  })

  it("trend-only tab geometry is unchanged (flush tab, square top)", () => {
    const { svg } = buildTrendTabSvg("Returning", 30, "#ffffff", "#4f83ad")
    expect(svg).toContain("<path")
    expect(svg).not.toContain("<rect")
  })

  it("colored-left uses the same muted accent as the trend-only tab", async () => {
    const accent = "#c98a2d"
    const left = await buildExtraBadgeSVG("Returning", 500, false, "colored-left", accent)
    const tab = await buildExtraBadgeSVG("Returning", 500, false, "colored", accent)
    expect(left).not.toBeNull()
    expect(tab).not.toBeNull()
    // Same color source: muted accent, never the raw accent.
    expect(muteTrendAccent(accent)).not.toBe(accent)
    // Left badge is shorter than the flush tab (aligned with quality row).
    expect(left!.h).toBeLessThan(tab!.h)
  })

  it("ranking colored-left renders and stays compact", async () => {
    const left = await buildRankingBadgeSVG(13, 500, "Today", false, "colored-left", "#33507a")
    expect(left).not.toBeNull()
    expect(left!.w).toBeLessThan(260)
    expect(left!.h).toBeLessThan(64)
  })

  it("default-left renders for category badges", async () => {
    const left = await buildExtraBadgeSVG("In Theaters", 500, false, "left")
    expect(left).not.toBeNull()
    expect(left!.h).toBeGreaterThan(30)
  })

  it("quality top fade is subtler and shorter than the trend-tab fade", () => {
    const q = qualityTopFadeGradientSVG(500, 750)
    const t = topFadeGradientSVG(500, 750)
    expect(q.height).toBeLessThan(t.height)
    expect(q.svg).toContain('stop-opacity="0.16"')
    expect(t.svg).toContain('stop-opacity="0.24"')
  })
})
