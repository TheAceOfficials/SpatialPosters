import { describe, expect, it } from "vitest"
import { normalizePosterLang, resolvePosterLang } from "@/lib/poster-locale"

describe("resolvePosterLang", () => {
  it("explicit lang param wins over region", () => {
    expect(resolvePosterLang({ langParam: "it", regionCode: "IN" })).toBe("it")
    expect(resolvePosterLang({ langParam: "en-US", regionCode: "IT" })).toBe("en")
  })

  it("bare request follows the resolved region language, never Italian by default", () => {
    expect(resolvePosterLang({ regionCode: "IN" })).toBe("en")
    expect(resolvePosterLang({ regionCode: "US" })).toBe("en")
    expect(resolvePosterLang({ regionCode: "IT" })).toBe("it")
    expect(resolvePosterLang({ regionCode: "FR" })).toBe("fr")
  })

  it("unknown lang/region falls back to English", () => {
    expect(resolvePosterLang({ langParam: "xx", regionCode: "ZZ" })).toBe("en")
    expect(resolvePosterLang({})).toBe("en")
    expect(normalizePosterLang("pt-BR")).toBe("pt")
    expect(normalizePosterLang(null)).toBeNull()
  })
})
