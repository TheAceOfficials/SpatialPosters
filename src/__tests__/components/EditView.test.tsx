import { describe, it, expect } from "vitest"
import { screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import EditView from "@/components/EditView"
import { renderWithCtx } from "@/__tests__/test-utils"
import type { SearchResult } from "@/lib/types"

const mockSelected: SearchResult = {
  id: 550,
  media_type: "movie",
  title: "Fight Club",
  name: "",
  poster_path: "/fc.jpg",
  release_date: "1999-10-15",
}

describe("EditView", () => {
  it("shows scratch landing when no item selected", () => {
    renderWithCtx(<EditView />)
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument()
    expect(screen.getByText("ui.arcLibraryCta")).toBeInTheDocument()
  })

  it("shows no key message when no tmdbKey", () => {
    renderWithCtx(<EditView />, { tmdbKey: "" })
    expect(screen.getByText("ui.noKey")).toBeInTheDocument()
  })

  it("shows curated showcase cards on the landing", () => {
    renderWithCtx(<EditView />)
    expect(screen.getByRole("button", { name: "The Batman" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "One Piece" })).toBeInTheDocument()
  })

  it("shows preview section when item selected", () => {
    renderWithCtx(<EditView />, { selected: mockSelected })
    expect(screen.getAllByText("ui.previewLive")[0]).toBeInTheDocument()
  })

  it("shows title when item selected", () => {
    renderWithCtx(<EditView />, { selected: mockSelected })
    expect(screen.getAllByText("Fight Club")[0]).toBeInTheDocument()
  })

  it("shows save poster button when item selected with previewPoster", () => {
    renderWithCtx(<EditView />, {
      selected: mockSelected,
      previewPoster: { file_path: "/clean.jpg", iso_639_1: null, vote_average: 0, width: 1000, height: 1500 },
    })
    expect(screen.getAllByText("ui.savePoster")[0]).toBeInTheDocument()
  })

  it("switches right tab on click", async () => {
    const u = userEvent.setup()
    renderWithCtx(<EditView />, {
      selected: mockSelected,
      posters: [{ file_path: "/clean.jpg", iso_639_1: null, vote_average: 0, width: 1000, height: 1500 }],
      previewPoster: { file_path: "/clean.jpg", iso_639_1: null, vote_average: 0, width: 1000, height: 1500 },
      selectedLogo: { file_path: "/logo.png", iso_639_1: "en", vote_average: 0, width: 200, height: 100 },
    })
    const transformTabs = screen.getAllByText("ui.transform")
    const desktopTransformTab = transformTabs.find((el) => el.closest(".tab-chip")) || transformTabs[0]
    await u.click(desktopTransformTab)
    expect(desktopTransformTab.closest("button")).toHaveClass("tab-chip-active")
  })
})
