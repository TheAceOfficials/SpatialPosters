type LogoLayoutInput = {
  readonly posterW: number
  readonly posterH: number
  readonly logoW: number
  readonly logoH: number
  readonly logoScale: number
  readonly logoOffsetX: number
  readonly logoOffsetY: number
  readonly hasBadges: boolean
}

type LogoBoxInput = Pick<LogoLayoutInput, "posterW" | "posterH" | "logoW" | "logoH" | "logoScale">

type LogoBox = {
  readonly width: number
  readonly height: number
}

type LogoLayout = LogoBox & {
  readonly left: number
  readonly top: number
}

type LogoOffsetBounds = {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
}

function sanePositive(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function cleanZero(value: number): number {
  return Object.is(value, -0) ? 0 : value
}

export function computeLogoBox(input: LogoBoxInput): LogoBox {
  const posterW = sanePositive(input.posterW, 1000)
  const posterH = sanePositive(input.posterH, 1500)
  const logoW = sanePositive(input.logoW, 1)
  const logoH = sanePositive(input.logoH, 1)
  const scalePct = Math.max(input.logoScale, 10) / 100
  const targetW = Math.min(Math.round(posterW * scalePct), posterW)
  const targetH = Math.round(logoH * (targetW / logoW))
  // Cap logo height at 25% of poster height so squarish logos do not
  // balloon over the artwork (and the face zone).
  const maxH = Math.round(posterH * 0.25)
  if (targetH <= maxH) return { width: targetW, height: targetH }

  const ratio = maxH / targetH
  return {
    width: Math.max(Math.round(targetW * ratio), 1),
    height: maxH,
  }
}

/**
 * Vertical nudge for the default logo position. With bottom genre/year/
 * rating badges visible the logo sits higher (-40 at 1500px height, -20 at
 * the standard 750) so its bottom edge clears the genre text instead of
 * crowding/overlapping it; on clean posters it rests lower (+40/+20) as
 * before. An explicit user logoOffsetY is added on top, so saved tweaks
 * keep working relative to the new default.
 */
function badgeOffsetFor(hasBadges: boolean, posterH: number): number {
  const step = Math.round(40 * posterH / 1500)
  return hasBadges ? -step : step
}

export function computeLogoLayout(input: LogoLayoutInput): LogoLayout {
  const posterW = sanePositive(input.posterW, 1000)
  const posterH = sanePositive(input.posterH, 1500)
  const box = computeLogoBox(input)
  const badgeOffset = badgeOffsetFor(input.hasBadges, posterH)
  const left = Math.round((posterW - box.width) / 2 + input.logoOffsetX)
  const top = Math.max(0, Math.round(posterH - box.height - posterH * 0.1 + input.logoOffsetY + badgeOffset))
  return { ...box, left, top }
}

export function computeLogoOffsetBounds(input: Omit<LogoLayoutInput, "logoOffsetX" | "logoOffsetY">): LogoOffsetBounds {
  const posterW = sanePositive(input.posterW, 1000)
  const posterH = sanePositive(input.posterH, 1500)
  const box = computeLogoBox(input)
  const badgeOffset = badgeOffsetFor(input.hasBadges, posterH)
  const halfX = Math.round((posterW - box.width) / 2)
  const baseTop = Math.round(posterH - box.height - posterH * 0.1 + badgeOffset)
  const maxY = Math.round(posterH * 0.1 - badgeOffset)
  return { minX: cleanZero(-halfX), maxX: cleanZero(halfX), minY: cleanZero(-baseTop), maxY: cleanZero(maxY) }
}
