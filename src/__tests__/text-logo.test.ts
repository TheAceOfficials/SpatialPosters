import { describe, expect, it } from "vitest"
import { layoutTextLogo, textLogoSvg } from "@/lib/text-logo"

describe("layoutTextLogo", () => {
  it("uppercases and fits a short title on one line", () => {
    const layout = layoutTextLogo("Fight Club", 400)
    expect(layout).not.toBeNull()
    expect(layout!.lines).toEqual(["FIGHT CLUB"])
    expect(layout!.width).toBeLessThanOrEqual(424)
  })

  it("wraps a long title into at most three lines within width", () => {
    const layout = layoutTextLogo("The Lord of the Rings: The Fellowship of the Ring", 400)
    expect(layout).not.toBeNull()
    expect(layout!.lines.length).toBeGreaterThan(1)
    expect(layout!.lines.length).toBeLessThanOrEqual(3)
    expect(layout!.width).toBeLessThanOrEqual(424)
  })

  it("shrinks a very long single word to fit", () => {
    const layout = layoutTextLogo("Supercalifragilisticexpialidocious", 400)
    expect(layout).not.toBeNull()
    expect(layout!.lines).toHaveLength(1)
    expect(layout!.fontSize).toBeLessThan(64)
  })

  it("returns null for empty titles", () => {
    expect(layoutTextLogo("   ")).toBeNull()
    expect(textLogoSvg("")).toBeNull()
  })

  it("escapes XML in the SVG", () => {
    const built = textLogoSvg("Tom & Jerry <3", 400)
    expect(built).not.toBeNull()
    expect(built!.svg).toContain("TOM &amp; JERRY")
    expect(built!.svg).toContain("&lt;3")
    expect(built!.svg).not.toContain("TOM & JERRY")
  })
})
