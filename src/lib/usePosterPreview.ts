import { useState, useRef, useEffect, useCallback } from "react"
import { usePSelector } from "@/lib/context"
import { useToast } from "@/components/Toast"

// In-memory cache of already-rendered previews (url -> object URL).
// Re-opening a title or toggling a setting back to a previous state shows
// the poster instantly instead of re-downloading (and possibly re-rendering
// server-side). Bounded so blob URLs do not accumulate forever.
const previewCache = new Map<string, string>()
const PREVIEW_CACHE_MAX = 24

function cacheGet(url: string): string | undefined {
  const hit = previewCache.get(url)
  if (hit) {
    // Refresh recency for LRU eviction.
    previewCache.delete(url)
    previewCache.set(url, hit)
  }
  return hit
}

function cacheSet(url: string, objUrl: string) {
  previewCache.set(url, objUrl)
  while (previewCache.size > PREVIEW_CACHE_MAX) {
    const oldest = previewCache.keys().next().value as string
    const stale = previewCache.get(oldest)
    previewCache.delete(oldest)
    if (stale && stale !== objUrl) URL.revokeObjectURL(stale)
  }
}

export function usePosterPreview() {
  const previewUrl = usePSelector((v) => v.previewUrl)
  const toast = useToast()
  const toastRef = useRef(toast)
  toastRef.current = toast

  const [imageError, setImageError] = useState(false)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [imgSrc, setImgSrc] = useState("")
  // Retry nonce: previewUrl does not change after an error, so a bump is
  // needed to restart the fetch.
  const [retryNonce, setRetryNonce] = useState(0)

  useEffect(() => {
    setImageError(false)
    if (!previewUrl) {
      setImgSrc("")
      setPreviewLoading(false)
      return
    }

    // Already rendered this exact preview: show it immediately, no spinner,
    // no network, no server render.
    const cached = cacheGet(previewUrl)
    if (cached) {
      setImgSrc(cached)
      setPreviewLoading(false)
      return
    }

    let cancelled = false
    const xhr = new XMLHttpRequest()
    // Spinner only if the request actually takes a while (>200ms), so fast
    // cached/CDN responses never flash a loader. The previous poster stays
    // visible underneath the whole time (no flicker, no blocking overlay).
    const loadDelay = setTimeout(() => {
      if (!cancelled) setPreviewLoading(true)
    }, 200)

    // Debounce: opening the editor (and dragging sliders) changes previewUrl
    // several times in quick succession as metadata/accent colors arrive.
    // Wait for the URL to settle so we fire one render request, not five
    // aborted ones that still burn server CPU.
    const debounce = setTimeout(() => {
      if (cancelled) return
      xhr.open("GET", previewUrl, true)
      xhr.responseType = "blob"
      xhr.onload = () => {
        clearTimeout(loadDelay)
        if (cancelled) return
        if (xhr.status === 200) {
          const objUrl = URL.createObjectURL(xhr.response as Blob)
          cacheSet(previewUrl, objUrl)
          setImgSrc(objUrl)
          setPreviewLoading(false)
        } else {
          setImageError(true)
          setPreviewLoading(false)
        }
      }
      xhr.onerror = () => {
        clearTimeout(loadDelay)
        if (cancelled) return
        setImageError(true)
        setPreviewLoading(false)
        toastRef.current.error("Failed to load poster preview")
      }
      xhr.send()
    }, 150)

    return () => {
      cancelled = true
      clearTimeout(debounce)
      clearTimeout(loadDelay)
      xhr.abort()
    }
  }, [previewUrl, retryNonce])

  const retry = useCallback(() => {
    if (previewUrl) previewCache.delete(previewUrl)
    setRetryNonce((n) => n + 1)
  }, [previewUrl])

  return {
    imageError,
    setImageError,
    previewLoading,
    imgSrc,
    retry,
  }
}
