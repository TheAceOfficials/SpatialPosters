import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import {
  uploadToImgBB,
  getImgBBUploadStatus,
  __resetImgBBUploadStateForTests,
} from "@/lib/imgbb-storage"

const RATE_LIMIT_BODY = JSON.stringify({
  status_code: 400,
  error: { message: "Rate limit reached.", code: 100 },
  status_txt: "Bad Request",
})

function mockFetchOnce(status: number, body: string) {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    json: async () => JSON.parse(body),
  }))
}

describe("ImgBB upload backoff", () => {
  beforeEach(() => {
    __resetImgBBUploadStateForTests()
    process.env.IMGBB_API_KEY = "test-key"
    delete process.env.KV_REST_API_URL
    delete process.env.KV_REST_API_TOKEN
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.IMGBB_API_KEY
  })

  it("enters cooldown on rate limit and skips subsequent uploads", async () => {
    const fetchMock = mockFetchOnce(400, RATE_LIMIT_BODY)
    vi.stubGlobal("fetch", fetchMock)

    const first = await uploadToImgBB(Buffer.from("x"), "a")
    expect(first).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const second = await uploadToImgBB(Buffer.from("y"), "b")
    expect(second).toBeNull()
    // No second network call while cooling down.
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const status = await getImgBBUploadStatus()
    expect(status.rateLimited).toBe(true)
    expect(status.lastError).toBe("Rate limit reached")
    expect(status.cooldownUntil).not.toBeNull()
  })

  it("records success and clears error state", async () => {
    const body = JSON.stringify({
      success: true,
      data: { url: "https://i.ibb.co/x/a.jpg", display_url: "https://i.ibb.co/x/a.jpg" },
    })
    vi.stubGlobal("fetch", mockFetchOnce(200, body))

    const res = await uploadToImgBB(Buffer.from("x"), "a")
    expect(res?.displayUrl).toContain("i.ibb.co")

    const status = await getImgBBUploadStatus()
    expect(status.rateLimited).toBe(false)
    expect(status.lastSuccessAt).not.toBeNull()
    expect(status.lastError).toBeNull()
  })

  it("retries once on transient 5xx then succeeds", async () => {
    const okBody = JSON.stringify({
      success: true,
      data: { url: "https://i.ibb.co/x/a.jpg", display_url: "https://i.ibb.co/x/a.jpg" },
    })
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502, text: async () => "bad gateway", json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => okBody, json: async () => JSON.parse(okBody) })
    vi.stubGlobal("fetch", fetchMock)

    const res = await uploadToImgBB(Buffer.from("x"), "a")
    expect(res).not.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  }, 15000)
})
