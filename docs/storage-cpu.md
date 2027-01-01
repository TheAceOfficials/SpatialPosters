---
title: Storage & CPU
permalink: /storage-cpu/
chapter: 6
group: Reference
description: How poster caching keeps repeat views fast and hosting free.
standfirst: Why a poster renders once, then serves from cache at near-zero CPU.
prev_url: /noxmedia-sync/
prev_title: NoxMedia Sync
next_url: /integrations/
next_title: Integrations
---


SpatialPosters is designed to run comfortably on free hosting. The rule is simple: **each poster renders once, then serves from cache.**

## How caching works

1. The first request for a poster renders it (artwork + logo + badges) and uploads the result to external storage.
2. Later requests redirect to the stored image with CDN-cacheable headers, so repeat views cost effectively no server CPU.
3. Dynamic posters (trend/ranking badges) stay cached for **7 days** instead of hours.
4. Changing a poster, logo, badge or setting creates a new variant that renders once; the old image is simply orphaned.
5. Auto-rotation variants each render once in the first cycle; afterwards rotation only picks a stored link.

## Storage providers

Configure any of these; SpatialPosters falls through in order **ImageKit → Cloudinary → ImgBB**, with Cloudflare R2 also supported:

| Provider | Notes |
| :--- | :--- |
| **ImageKit** | Forever Free, no credit card (3GB storage, 20GB/mo bandwidth). First priority when configured. |
| **Cloudinary** | Generous free tier with global CDN delivery. |
| **ImgBB** | Free, no credit card. The free API enforces an upload rate limit, so it works best as a fallback. |
| **Cloudflare R2** | S3-compatible persistent cache with free egress. |

Uploads are paced and rate-limit cooldowns are shared across instances, so a burst of new renders (for example after a settings change) cannot hammer a provider. Stored filenames are deterministic with overwrite, so re-renders replace instead of piling up. The health/status page shows each provider's last success, last error and cooldown state.

## Settings storage

Saved defaults and mappings live in Upstash Redis (KV) when connected, and the server copy is the single source of truth across browser and homescreen app. Environment variable names are listed in [Installation & Environment]({{ '/installation/' | relative_url }}) and the full [Environment Reference]({{ '/configuration/' | relative_url }}).
