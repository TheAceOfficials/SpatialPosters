import { describe, expect, it } from "vitest"
import { readFile } from "node:fs/promises"
import path from "node:path"

// Regression: preview surfaces render the final /api/poster image, which
// already has the title logo baked in. Adding a separate logo <img> overlay
// on top showed the logo twice (home fan stack, lightbox, My Posters tile).
const SURFACES = [
  "src/components/SavedPostersBundle.tsx",
  "src/components/PosterLightbox.tsx",
  "src/components/MoodBoardTile.tsx",
]

describe("no double logo overlay on rendered posters", () => {
  it.each(SURFACES)("%s uses /api/poster without a logo overlay img", async (file) => {
    const source = await readFile(path.join(process.cwd(), file), "utf8")
    expect(source).toContain("/api/poster/")
    expect(source).not.toMatch(/logoPath[^)]*\)\s*&&\s*\(/)
    expect(source).not.toContain("Logo Overlay")
    expect(source).not.toContain("Logo overlay")
  })
})
