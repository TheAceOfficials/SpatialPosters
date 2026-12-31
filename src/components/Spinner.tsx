// From Uiverse.io by mrhyddenn - https://uiverse.io/mrhyddenn/black-bullfrog-16
// MIT License, Copyright (c) mrhyddenn
"use client"

/**
 * 12-blade fading spinner (iOS-style), adapted from Uiverse.io.
 * Class names are scoped with the `sp-` prefix; styles live in globals.css
 * (.sp-spinner). Reduced motion is respected via the global media query.
 */
export function Spinner({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`sp-spinner ${className}`}
      style={{ fontSize: size }}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="sp-spinner-blade" />
      ))}
    </span>
  )
}
