"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Check, Copy, Info, Link2, RefreshCw, Tv, Unlink } from "lucide-react"
import { useT } from "@/lib/contexts/TranslationContext"

export interface NoxMediaStatusData {
  connected: boolean
  state: "connected" | "stale" | "not_connected"
  stale: boolean
  connectedAt: string | null
  syncedAt: string | null
  titleCount: number
  pairingExpiresAt: string | null
  lastError: string | null
}

async function fetchStatus(): Promise<NoxMediaStatusData> {
  const res = await fetch("/api/noxmedia/status")
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as NoxMediaStatusData
  if (typeof data?.connected !== "boolean") throw new Error("Invalid status payload")
  return data
}

function useNoxMediaStatus() {
  const [status, setStatus] = useState<NoxMediaStatusData | null>(null)
  const [error, setError] = useState(false)
  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchStatus())
      setError(false)
    } catch {
      setError(true)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  return { status, error, refresh, setStatus }
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, "0")}`
}

function stateBadgeClass(state: NoxMediaStatusData["state"]): string {
  if (state === "connected") return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
  if (state === "stale") return "bg-amber-500/10 text-amber-400 border-amber-500/20"
  return "bg-white/5 text-zinc-400 border-white/5"
}

/** Settings section: pairing-code connect flow, sync state, disconnect. */
export function NoxMediaSettingsSection() {
  const { t } = useT()
  const { status, error, refresh } = useNoxMediaStatus()
  const [infoOpen, setInfoOpen] = useState(false)
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [clearData, setClearData] = useState(false)
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
    }
  }, [])

  // While a pairing code is on screen: tick the countdown and poll status so
  // the section flips to Connected as soon as NoxMedia pairs.
  useEffect(() => {
    if (!pairing) return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(() => void refresh(), 3000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [pairing, refresh])

  useEffect(() => {
    if (status?.connected) setPairing(null)
  }, [status?.connected])

  const generateCode = async () => {
    setBusy(true)
    try {
      const res = await fetch("/api/noxmedia/pairing-code", { method: "POST" })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = (await res.json()) as { code: string; expiresAt: string }
      setPairing(data)
      setNow(Date.now())
    } catch {
      setPairing(null)
      toast.error(t("ui.noxmediaStatusError"))
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const copyCode = async () => {
    if (!pairing) return
    try {
      await navigator.clipboard.writeText(pairing.code)
      setCopied(true)
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable (permissions/insecure context): the code stays
      // visible for manual entry.
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      const res = await fetch("/api/noxmedia/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearData }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setClearData(false)
      await refresh()
    } catch {
      toast.error(t("ui.noxmediaStatusError"))
    } finally {
      setBusy(false)
    }
  }

  const codeExpired = pairing ? Date.parse(pairing.expiresAt) <= now : false
  const stateLabel = !status
    ? null
    : status.state === "connected"
      ? t("ui.noxmediaConnected")
      : status.state === "stale"
        ? t("ui.noxmediaStale")
        : t("ui.noxmediaNotConnected")

  return (
    <div className="bg-surface/50 border border-surface2/60 rounded-xl p-3.5 space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between text-[11px] font-medium text-muted px-0.5">
        <span className="flex items-center gap-1.5 text-zinc-200 font-semibold">
          <Tv className="w-3.5 h-3.5 text-sky-400" />
          <span>{t("ui.noxmediaTitle")}</span>
          <button
            type="button"
            aria-expanded={infoOpen}
            aria-label={t("ui.noxmediaTitle")}
            onClick={() => setInfoOpen((v) => !v)}
            className="text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
          >
            <Info className="w-3.5 h-3.5" />
          </button>
        </span>
        {status && stateLabel && (
          <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${stateBadgeClass(status.state)}`}>
            {stateLabel}
          </span>
        )}
      </div>

      {infoOpen && (
        <p className="text-[11px] text-zinc-300 leading-relaxed bg-white/[0.04] border border-white/[0.06] rounded-lg px-3 py-2 animate-fade-in">
          {t("ui.noxmediaInfo")}
        </p>
      )}

      <p className="text-[10px] text-muted leading-tight">{t("ui.noxmediaHint")}</p>

      {error && !status && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-rose-300">{t("ui.noxmediaStatusError")}</span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            {t("ui.refresh")}
          </button>
        </div>
      )}

      {status && !status.connected && !pairing && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void generateCode()}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-medium bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 active:scale-[0.98] transition-all border border-sky-500/20 cursor-pointer disabled:opacity-50"
        >
          <Link2 className="w-3.5 h-3.5" />
          {t("ui.noxmediaConnect")}
        </button>
      )}

      {status && !status.connected && pairing && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] text-zinc-300">{t("ui.noxmediaPairingCode")}</p>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-center text-lg font-mono font-bold tracking-widest py-2 px-3 rounded-lg bg-black/40 border border-white/10 text-white select-all">
              {pairing.code}
            </span>
            <button
              type="button"
              onClick={() => void copyCode()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-medium bg-white/[0.05] text-zinc-200 hover:bg-white/[0.1] border border-white/10 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t("ui.noxmediaCopied") : t("ui.noxmediaCopyCode")}
            </button>
          </div>
          {codeExpired ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-amber-300">{t("ui.noxmediaCodeExpired")}</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void generateCode()}
                className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer disabled:opacity-50"
              >
                {t("ui.noxmediaNewCode")}
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-muted">
              {t("ui.noxmediaWaiting")} {t("ui.noxmediaCodeExpires", { time: formatCountdown(Date.parse(pairing.expiresAt) - now) })}
            </p>
          )}
        </div>
      )}

      {status?.connected && (
        <div className="space-y-2 pt-0.5">
          {status.syncedAt ? (
            <p className="text-[11px] text-zinc-300">
              {t("ui.noxmediaLastSync", { time: new Date(status.syncedAt).toLocaleString() })}
              {" · "}
              {t("ui.noxmediaTitles", { count: status.titleCount })}
            </p>
          ) : (
            <p className="text-[11px] text-amber-300">{t("ui.noxmediaNeverSynced")}</p>
          )}
          {status.stale && status.syncedAt && (
            <p className="text-[11px] text-amber-300">{t("ui.noxmediaDetectStale")}</p>
          )}
          {status.lastError && (
            <p className="text-[11px] text-rose-300">{t("ui.noxmediaLastError", { error: status.lastError })}</p>
          )}
          <p className="text-[10px] text-muted leading-tight">{t("ui.noxmediaSyncHint")}</p>
          <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={clearData}
              onChange={(e) => setClearData(e.target.checked)}
              className="accent-rose-500"
            />
            {t("ui.noxmediaClearData")}
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void disconnect()}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-medium bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 active:scale-[0.98] transition-all border border-rose-500/20 cursor-pointer disabled:opacity-50"
          >
            <Unlink className="w-3.5 h-3.5" />
            {t("ui.noxmediaDisconnect")}
          </button>
        </div>
      )}
    </div>
  )
}

/** Compact diagnostics row: Connected / Stale (>7d) / Not connected / error. */
export function NoxMediaStatusRow() {
  const { t } = useT()
  const { status, error } = useNoxMediaStatus()

  const dotClass = error && !status
    ? "bg-rose-400"
    : status?.state === "connected"
      ? "bg-emerald-400"
      : status?.state === "stale"
        ? "bg-amber-400"
        : "bg-zinc-500"

  const value = error && !status
    ? t("ui.noxmediaStatusError")
    : !status
      ? "…"
      : status.state === "not_connected"
        ? t("ui.noxmediaNotConnected")
        : `${status.state === "stale" ? t("ui.noxmediaStale") : t("ui.noxmediaConnected")}${
            status.syncedAt
              ? ` · ${new Date(status.syncedAt).toLocaleString()} · ${t("ui.noxmediaTitles", { count: status.titleCount })}`
              : ""
          }`

  return (
    <div className="flex items-center justify-between gap-2 py-1 px-0.5">
      <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
        NoxMedia
      </span>
      <span className="text-[11px] text-zinc-400 text-right truncate">{value}</span>
    </div>
  )
}
