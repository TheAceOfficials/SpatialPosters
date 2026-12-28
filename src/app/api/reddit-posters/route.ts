import { NextResponse } from "next/server"
import { fetchRedditPostersWithStatus } from "@/lib/reddit-poster-service"

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const tmdbId = searchParams.get("tmdbId")
    const force = searchParams.get("force") === "true"

    if (!tmdbId || !/^\d+$/.test(tmdbId)) {
      return NextResponse.json(
        { error: "Missing or invalid tmdbId parameter" },
        { status: 400 },
      )
    }

    const { posters, status, source } = await fetchRedditPostersWithStatus(tmdbId, force)

    return NextResponse.json({
      success: true,
      count: posters.length,
      posters,
      // Honest bridge state so the UI can tell "no posters posted yet"
      // apart from "Reddit blocked us / credentials not configured".
      status,
      source,
    })
  } catch (error) {
    console.error("[Reddit API Route Error]:", error)
    return NextResponse.json(
      { error: "Internal Server Error", posters: [], status: "error", source: "none" },
      { status: 500 },
    )
  }
}
