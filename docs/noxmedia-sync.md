---
title: NoxMedia Sync Guide
permalink: /noxmedia-sync/
chapter: 5
group: NoxMedia
description: Pair NoxMedia once and detect real quality from your own library.
standfirst: Pair once, sync your library quality, and detect it per title in the editor.
prev_url: /badges-logos/
prev_title: Badges & Logos
next_url: /storage-cpu/
next_title: Storage & CPU
---


SpatialPosters can show the **real quality of your own files** on posters — not a guess, and not external stream data. Pair it once with [NoxMedia](https://github.com/TheAceOfficials/NoxMedia) and the editor can detect each title's actual resolution and format from your library.

## How it works

A public HTTPS site cannot reach a server on your home network, so the data flows the other way: **NoxMedia pushes a small quality list to SpatialPosters**. The sync contains only title IDs (TMDB/IMDb) and quality — never file names, channels, sessions or API keys. Because the last sync is stored, detection keeps working even while your NoxMedia server is off.

## Pairing (one time)

1. In SpatialPosters, open **Settings → NoxMedia quality sync** and choose **Connect** to get a pairing code.
2. In NoxMedia, open **Settings → SpatialPosters**, enter your SpatialPosters address and the pairing code, then **Connect**.
3. The first sync runs automatically. You should see how many titles were synced.

The SpatialPosters address field in NoxMedia starts blank on purpose — enter your own instance address. On a new device, pair once with a fresh code; the sync token itself never leaves the device it was issued to.

## Detecting quality

1. Open any title in the SpatialPosters editor.
2. In the **Badge** tab, click **Detect quality from NoxMedia**.
3. The real resolution/format from your library fills in. Tweak it if you disagree, then **Save Poster**.

Notes:

- If a title has several versions, the best one wins. For series, a majority rule applies so one 4K episode does not label a whole show 4K.
- Detection is per title, when you edit — nothing is applied to your whole library at once.
- Sync again after adding new files: **Sync now** in NoxMedia, or it runs after a library scan. The status row in SpatialPosters Settings shows connected / stale / not connected and the last sync time.

## Troubleshooting

- **"Not in your NoxMedia library"** — the title was not in the last sync. Check it exists in NoxMedia with a TMDB or IMDb match, then sync again.
- **Stale data warning** — sync once from NoxMedia; detection still works from the old data meanwhile.
- **Pairing code rejected** — codes expire; generate a fresh one in SpatialPosters Settings.
- **Wrong quality** — your manual tweak always wins over detection.
