import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import {
  isImageKitConfigured,
  getImageKitConfig,
  uploadToImageKit,
  getImageKitCachedUrl,
  getImageKitCachedUrlAsync,
  setImageKitCachedUrlAsync,
  getImageKitUploadStatus,
  __resetImageKitUploadStateForTests,
} from "@/lib/imagekit-storage"
import { externalStorageProviderOrder } from "@/lib/poster-runtime-cache"

describe("ImageKit Storage Adapter", () => {
  const origEnv = { ...process.env }

  beforeEach(() => {
    delete process.env.IMAGEKIT_PRIVATE_KEY
    delete process.env.IMAGEKIT_PUBLIC_KEY
    delete process.env.IMAGEKIT_URL_ENDPOINT
    delete process.env.SPATIALPOSTERS_IMAGEKIT_PRIVATE_KEY
    delete process.env.SPATIALPOSTERS_IMAGEKIT_URL_ENDPOINT
    __resetImageKitUploadStateForTests()
  })

  afterEach(() => {
    process.env = { ...origEnv }
    vi.restoreAllMocks()
  })

  function configure() {
    process.env.IMAGEKIT_PRIVATE_KEY = "private_test_key"
    process.env.IMAGEKIT_PUBLIC_KEY = "public_test_key"
    process.env.IMAGEKIT_URL_ENDPOINT = "https://ik.imagekit.io/testid/"
  }

  it("is inactive until private key and URL endpoint are set", async () => {
    expect(isImageKitConfigured()).toBe(false)
    process.env.IMAGEKIT_PRIVATE_KEY = "private_test_key"
    expect(isImageKitConfigured()).toBe(false)
    expect(await uploadToImageKit(Buffer.from("x"), "abc.jpg")).toBeNull()
    configure()
    expect(isImageKitConfigured()).toBe(true)
    expect(getImageKitConfig()?.urlEndpoint).toBe("https://ik.imagekit.io/testid")
  })

  it("stores and retrieves registry URL mappings", async () => {
    const key = "imagekit_test_key_1"
    const url = "https://ik.imagekit.io/testid/spatialposters/abc.jpg"
    expect(getImageKitCachedUrl(key)).toBeNull()
    await setImageKitCachedUrlAsync(key, url)
    expect(getImageKitCachedUrl(key)).toBe(url)
    expect(await getImageKitCachedUrlAsync(key)).toBe(url)
  })

  it("uploads with basic auth, deterministic name, folder and overwrite", async () => {
    configure()
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          url: "https://ik.imagekit.io/testid/spatialposters/abc123.jpg",
          fileId: "file_1",
          filePath: "/spatialposters/abc123.jpg",
          name: "abc123.jpg",
        }),
        { status: 200 }
      )
    )

    const result = await uploadToImageKit(Buffer.from("fake-jpeg"), "abc123.jpg")
    expect(result?.url).toBe("https://ik.imagekit.io/testid/spatialposters/abc123.jpg")

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe("https://upload.imagekit.io/api/v1/files/upload")
    expect(init.method).toBe("POST")
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe(
      `Basic ${Buffer.from("private_test_key:").toString("base64")}`
    )
    const form = init.body as FormData
    expect(form.get("fileName")).toBe("abc123.jpg")
    expect(form.get("folder")).toBe("/spatialposters")
    expect(form.get("useUniqueFileName")).toBe("false")
    expect(form.get("overwriteFile")).toBe("true")
    expect(form.get("file")).toBeInstanceOf(Blob)
  })

  it("records failure status and enters cooldown on 429", async () => {
    configure()
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ message: "Rate limit exceeded" }), { status: 429 })
    )
    expect(await uploadToImageKit(Buffer.from("x"), "abc.jpg")).toBeNull()
    const status = await getImageKitUploadStatus()
    expect(status.configured).toBe(true)
    expect(status.rateLimited).toBe(true)
    expect(status.lastError).toBe("Rate limit reached")
    expect(status.cooldownUntil).not.toBeNull()
  })

  it("provider priority: ImageKit first, then Cloudinary, ImgBB fallback", () => {
    expect(externalStorageProviderOrder({ imagekit: true, cloudinary: true, imgbb: true }))
      .toEqual(["imagekit", "cloudinary", "imgbb"])
    expect(externalStorageProviderOrder({ imagekit: false, cloudinary: false, imgbb: true }))
      .toEqual(["imgbb"])
    expect(externalStorageProviderOrder({ imagekit: true, cloudinary: false, imgbb: true }))
      .toEqual(["imagekit", "imgbb"])
    expect(externalStorageProviderOrder({ imagekit: false, cloudinary: false, imgbb: false }))
      .toEqual([])
  })
})
