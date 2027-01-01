<div align="center">

  <img src="public/Screen/banner.jpg" alt="SpatialPosters Banner" width="100%" style="border-radius: 14px; margin-bottom: 20px; box-shadow: 0 20px 50px rgba(0,0,0,0.6);" />

  <h1>SpatialPosters</h1>
  <p><b>Dynamic poster studio & artwork engine for Stremio, Jellyfin, Plex and Emby</b></p>
  <p>By <a href="https://github.com/TheAceOfficials"><b>The Ace (@TheAceOfficials)</b></a></p>

  <p align="center">
    <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FTheAceOfficials%2FSpatialPosters"><img src="https://vercel.com/button" alt="Deploy with Vercel" /></a>
    <a href="#quick-install"><img src="https://img.shields.io/badge/Docker-Supported-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" /></a>
    <a href="https://patreon.com/theaceofficials"><img src="https://img.shields.io/badge/Patreon-Support-FF424D?style=flat-square&logo=patreon&logoColor=white" alt="Support on Patreon" /></a>
    <img src="https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/License-AGPL--3.0-blue?style=flat-square" alt="License AGPL-3.0" />
  </p>

</div>

SpatialPosters turns plain thumbnails into clean, studio-grade posters: textless artwork, title logos, trend and quality badges, and ratings — rendered once, cached, and served fast to your media apps.

<div align="center">
  <img src="public/Screen/poster1.jpg" alt="Poster output" width="19%" style="border-radius: 8px; margin: 0 0.5%;" />
  <img src="public/Screen/poster2.jpg" alt="Poster output" width="19%" style="border-radius: 8px; margin: 0 0.5%;" />
  <img src="public/Screen/poster3.jpg" alt="Poster output" width="19%" style="border-radius: 8px; margin: 0 0.5%;" />
  <img src="public/Screen/poster4.jpg" alt="Poster output" width="19%" style="border-radius: 8px; margin: 0 0.5%;" />
  <img src="public/Screen/poster5.jpg" alt="Poster output" width="19%" style="border-radius: 8px; margin: 0 0.5%;" />
</div>

## ✨ SpatialPosters Exclusive Features

SpatialPosters is a fork of [Pictorium](https://github.com/Eful97/Pictorium) by [Eful97](https://github.com/Eful97) — full credit for the original engine belongs to its author and contributors. The features below were built specifically for SpatialPosters by **The Ace ([@TheAceOfficials](https://github.com/TheAceOfficials))**. Full details: [docs/features.md](docs/features.md) · [Documentation site](https://theaceofficials.github.io/SpatialPosters/).

**Real quality from your own library**
- **NoxMedia quality sync** — pair with [NoxMedia](https://github.com/TheAceOfficials/NoxMedia) via a one-time code; only title IDs + quality sync, never files, channels, sessions or API keys.
- **Detect quality from NoxMedia** — one click in the editor fills the real resolution/format from your library; tweak before saving. Works from the last sync even while your server is off.

**Badges & logos, tuned for TV**
- **Dynamic trend tab** — muted colour derived from each poster's accent, subtle top vignette; moves left as a semi-rectangular badge when a quality badge is present.
- **Trend categories** — *Coming Soon*, *In Theaters*, *New Ep · 12 Jan*, *Final Season*, *Hidden Gem*, anime demographics and more, each with its own toggle.
- **Auto-Detect Accent & Top Edge Colors** — poster accent/top-edge extraction that drives badge colours and ambient tint (repaired and tuned in this fork).
- **4K Quality & Audio Indicators** — user-tweakable resolution/format badges (4K, HDR, Dolby Vision/Atmos, IMAX…) set manually or detected from NoxMedia, instead of relying only on external stream-manifest data.
- **Smart logo placement + text logo fallback** — logo keeps its classic spot, nudges only to avoid a face; no logo available means a clean generated wordmark.
- **Correct badge language** — explicit language/region wins, English fallback, never a silent switch.

**Your artwork, your way**
- **Universal Custom Poster URL Import** — paste any direct image URL (Pinterest, Reddit, ThePosterDB, Imgur, anywhere) and SpatialPosters composites logos and badges onto it.
- **Reddit community bridge** — r/SpatialPosters posters inside the editor when Reddit API credentials are configured (subject to Reddit's API access rules).

**Fast on free hosting**
- **External poster storage** — ImageKit, Cloudinary, ImgBB or Cloudflare R2 with automatic fall-through, upload pacing and rate-limit cooldowns.
- **CDN-cacheable delivery + 7-day dynamic cache** — each poster renders once, then serves from cache, sharply cutting server CPU.
- **Server-synced settings** — saved defaults are the single source of truth across browser and homescreen app; global OFF switches suppress badges everywhere for a truly clean look.
- **Responsive live preview** — previous poster stays visible, rapid changes debounce into one render, rendered previews are reused instantly.

Also included from the upstream engine: 24-hour poster auto-rotation, multi-provider ratings and Top 10 ribbons, smart season/anime unpacking, backup & restore, and Trakt/TVDB/IMDb catalog sourcing. See [docs/features.md](docs/features.md).

## 🚀 Quick Install

**Vercel (recommended, free):** click **Deploy with Vercel** above, connect Upstash Redis from Vercel Integrations, and set `SPATIALPOSTERS_TMDB_KEY` (free from [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api)). Optional storage keys (ImageKit/Cloudinary/ImgBB/R2) unlock the CPU savings — see [docs/configuration.md](docs/configuration.md).

**Docker:**
```bash
docker compose up -d
```

**Local development** (Node.js 18+, 20+ recommended):
```bash
git clone https://github.com/TheAceOfficials/SpatialPosters.git
cd SpatialPosters
npm install
cp .env.example .env.local   # set SPATIALPOSTERS_TMDB_KEY
npm run dev                  # http://localhost:3000
```

## 📺 Connect Your Apps

- **Stremio:** configure defaults in Settings, then install via the Install Hub manifest URL (`https://<your-domain>/c/<config_token>/manifest.json`).
- **Jellyfin / Plex / Emby:** use the direct poster endpoints `https://<your-domain>/api/poster/movie/<tmdbId>` and `https://<your-domain>/api/poster/tv/<tmdbId>`.

Step-by-step guides: [docs/integrations.md](docs/integrations.md) · Full environment reference: [docs/configuration.md](docs/configuration.md)

## 💖 Support

SpatialPosters is free and open source. If it improves your library, consider supporting future projects by **@TheAceOfficials** on [Patreon](https://patreon.com/theaceofficials) — Coffee Supporter ($3/mo), Priority Feature Requester ($5/mo), or Supporter Hall of Fame ($10/mo).

## 🤝 Acknowledgments

SpatialPosters started as a fork of [**Pictorium**](https://github.com/Eful97/Pictorium) by [**@Eful97**](https://github.com/Eful97). The original artwork engine and the upstream capabilities listed above are their work — thank you. Both projects are open-source tools for cinephiles; check out both repositories.

## 📄 License

Licensed under **AGPL-3.0** — see [LICENSE](LICENSE).

<div align="center">
  <p>Crafted with ❤️ by <a href="https://github.com/TheAceOfficials"><b>@TheAceOfficials</b></a></p>
</div>
