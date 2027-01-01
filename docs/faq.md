---
title: FAQ
permalink: /faq/
---

# FAQ

## Is SpatialPosters free?

Yes — free and open source under **AGPL-3.0**, and designed to run on free hosting tiers. If it improves your library, you can support development on [Patreon](https://patreon.com/theaceofficials).

## How is this different from Pictorium?

SpatialPosters is a fork of [Pictorium](https://github.com/Eful97/Pictorium) by Eful97, kept deliberately simple and minimal. On top of the upstream engine it adds [exclusive features]({{ '/features/' | relative_url }}): NoxMedia real-quality sync, external poster storage with CDN caching, dynamic trend categories, smart logo placement with text-logo fallback, universal custom poster URL import, and server-synced settings.

## Why do my settings look different in the browser and the homescreen app?

They shouldn't anymore: saved defaults are stored on the server and are the single source of truth. If an old copy lingers, open Settings once and re-save; both contexts will read the same values afterwards.

## A badge shows in the wrong language. Why?

Badge language resolves as explicit language → your region → English. Check your language/region in Settings, then clear your media app's cache so posters re-render in the right language.

## Quality detection says the title is not in my library.

The title was not part of the last NoxMedia sync — usually it has no TMDB/IMDb match in NoxMedia yet, or it was added after the last sync. Fix the match, sync again from NoxMedia, and retry. See the [NoxMedia Sync Guide]({{ '/noxmedia-sync/' | relative_url }}).

## Posters look unchanged in my media app after editing.

Catalogs cache for a few minutes and media apps cache artwork aggressively. Wait a few minutes, then clear the app's image cache (for example in Nuvio/Stremio) and reload.

## Can I use my own poster artwork?

Yes. **Universal Custom Poster URL Import** accepts any direct image URL — Pinterest, Reddit, ThePosterDB, Imgur, anywhere — and composites logos and badges onto it in the editor.

## Does the Reddit bridge work?

It needs Reddit API credentials (`REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET`) and depends on Reddit's current API access rules. Without credentials the Reddit tab reports `not_configured`; everything else works normally.

## Who made this?

SpatialPosters is built by **The Ace ([@TheAceOfficials](https://github.com/TheAceOfficials))**, as a fork of Pictorium by Eful97. Full credit for the original engine belongs to its author and contributors.
