import { FONT_FILES } from "./fonts"
import { escSvg, estimateTextWidth, fontFamilyFor } from "./badge-svg-shared"

/**
 * Text-logo fallback: when TMDB has no logo for a title, the clean poster
 * gets an auto wordmark built from the title instead of falling back to a
 * language poster with a printed title. Uppercase, heavy weight, slight
 * horizontal compression (condensed feel without a condensed font file),
 * letter-spacing and a soft shadow so it reads like a real title logo.
 */

export interface TextLogoLayout {
  readonly lines: string[]
  readonly fontSize: number
  readonly letterSpacing: number
  readonly width: number
  readonly height: number
  readonly lineHeight: number
}

const MAX_LINES = 3
const CONDENSE = 0.86

function normalizeTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().toUpperCase()
}

/** Greedy word wrap into at most MAX_LINES lines at the given font size. */
function wrapTitle(title: string, fontSize: number, letterSpacing: number, maxWidth: number): string[] | null {
  const words = title.split(" ").filter(Boolean)
  if (words.length === 0) return null
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    const w = (estimateTextWidth(candidate, fontSize) + letterSpacing * candidate.length) * CONDENSE
    if (w <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
      if (lines.length >= MAX_LINES) return null
    }
  }
  if (current) lines.push(current)
  if (lines.length > MAX_LINES) return null
  // A single over-long word must still fit on its own line.
  for (const line of lines) {
    const w = (estimateTextWidth(line, fontSize) + letterSpacing * line.length) * CONDENSE
    if (w > maxWidth) return null
  }
  return lines
}

export function layoutTextLogo(rawTitle: string, maxWidth = 400): TextLogoLayout | null {
  const title = normalizeTitle(rawTitle)
  if (!title) return null
  // Largest size that fits: short titles get a bold wordmark, long titles
  // wrap and shrink. Floor keeps even very long titles legible.
  for (let fontSize = 64; fontSize >= 26; fontSize -= 2) {
    const letterSpacing = Math.round(fontSize * 0.06)
    const lines = wrapTitle(title, fontSize, letterSpacing, maxWidth)
    if (!lines) continue
    const lineHeight = Math.round(fontSize * 1.08)
    const width = Math.max(
      ...lines.map((l) => Math.round((estimateTextWidth(l, fontSize) + letterSpacing * l.length) * CONDENSE)),
    )
    return {
      lines,
      fontSize,
      letterSpacing,
      width: Math.min(width + 24, maxWidth + 24),
      height: lineHeight * lines.length + 20,
      lineHeight,
    }
  }
  // Extremely long single word: hard-shrink to fit one line.
  const fontSize = 26
  const letterSpacing = 2
  const est = (estimateTextWidth(title, fontSize) + letterSpacing * title.length) * CONDENSE
  const scale = Math.min(1, maxWidth / Math.max(est, 1))
  const fitted = Math.max(16, Math.floor(fontSize * scale))
  return {
    lines: [title],
    fontSize: fitted,
    letterSpacing,
    width: maxWidth + 24,
    height: Math.round(fitted * 1.08) + 20,
    lineHeight: Math.round(fitted * 1.08),
  }
}

export function textLogoSvg(rawTitle: string, maxWidth = 400): { svg: string; layout: TextLogoLayout } | null {
  const layout = layoutTextLogo(rawTitle, maxWidth)
  if (!layout) return null
  const { lines, fontSize, letterSpacing, width, height, lineHeight } = layout
  const cx = width / 2
  const firstBaseline = 10 + fontSize * 0.92
  const tspans = lines
    .map((line, i) => `<text x="${cx}" y="${Math.round(firstBaseline + i * lineHeight)}" text-anchor="middle" font-family="${fontFamilyFor(line)}" font-weight="900" font-size="${fontSize}" letter-spacing="${letterSpacing}" fill="#ffffff">${escSvg(line)}</text>`)
    .join("")
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000000" flood-opacity="0.75"/></filter></defs><g filter="url(#s)" transform="translate(${cx} 0) scale(${CONDENSE} 1) translate(${-cx} 0)">${tspans}</g></svg>`
  return { svg, layout }
}

export async function renderTextLogoPng(
  rawTitle: string,
  maxWidth = 400,
): Promise<{ png: Buffer; w: number; h: number } | null> {
  const built = textLogoSvg(rawTitle, maxWidth)
  if (!built) return null
  const { Resvg } = await import("@resvg/resvg-js")
  const resvg = new Resvg(built.svg, {
    fitTo: { mode: "width", value: built.layout.width },
    font: { fontFiles: [...FONT_FILES], loadSystemFonts: false },
  })
  return { png: Buffer.from(resvg.render().asPng()), w: built.layout.width, h: built.layout.height }
}
