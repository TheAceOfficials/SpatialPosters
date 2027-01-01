---
title: Exclusive Features
permalink: /features/
chapter: 3
group: Features
description: The features built specifically for SpatialPosters, in depth.
standfirst: Real library quality, dynamic badges, smart logos, and storage that keeps hosting free.
prev_url: /configuration/
prev_title: Environment Reference
next_url: /badges-logos/
next_title: Badges & Logos
---


SpatialPosters is a fork of [Pictorium](https://github.com/Eful97/Pictorium) by Eful97; full credit for the original engine belongs to its author and contributors. The features below were built specifically for SpatialPosters by The Ace ([@TheAceOfficials](https://github.com/TheAceOfficials)).

## Real quality from your own library
- **NoxMedia quality sync** — one-time pairing code; NoxMedia pushes only title IDs and quality (never file names, channels, sessions, or API keys), because a public HTTPS site cannot reach a home-network server.
- **Detect quality from NoxMedia** — editor button fills real resolution/format from the last sync, tweakable before saving; works while the server is off. Series use a majority rule so one 4K episode does not label a whole show 4K.

## Badges & logos
- **Dynamic trend tab + categories** — muted per-poster accent, subtle vignette, semi-rectangular left badge beside quality badges, per-category toggles.
- **Auto-Detect Accent & Top Edge Colors** — accent/top-edge extraction driving badge colours and ambient tint; repaired and tuned in this fork.
- **4K Quality & Audio Indicators** — resolution/format/audio badges the user can set and tweak per title, or detect from NoxMedia, rather than depending solely on external stream-manifest data.
- **Smart logo placement** — classic position by default, small nudge only to avoid a face, manual offset always wins. **Text logo fallback** generates a wordmark when no logo exists.
- **Badge language** — explicit language > region > English.

## Artwork import
- **Universal Custom Poster URL Import** — any direct image URL (Pinterest, Reddit, ThePosterDB, Imgur, …) composited with logos/badges in the studio.
- **Reddit community bridge** — r/SpatialPosters posters in the editor when Reddit API credentials are configured; availability depends on Reddit's API access rules.

## Performance & storage
- External storage with fall-through: ImageKit → Cloudinary → ImgBB, plus Cloudflare R2; deterministic filenames, upload pacing, shared rate-limit cooldowns, health status.
- CDN-cacheable redirects and 7-day dynamic poster cache: render once, serve from cache, minimal free-tier CPU.

## Editor & settings
- Server-synced defaults (single source of truth), global OFF master switch, responsive preview with debounce and reuse, admin PIN protection.

## From the upstream engine
24-hour auto-rotation, multi-provider ratings, Top 10 ribbons, awards, smart season/anime unpacking, backup & restore, Fanart.tv sourcing, Trakt/TVDB/IMDb catalogs.
