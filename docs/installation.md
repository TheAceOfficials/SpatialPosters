---
title: Installation & Environment
permalink: /installation/
chapter: 1
group: Getting started
description: Deploy SpatialPosters on a free tier and set the keys it needs.
standfirst: Deploy your own instance in minutes — Vercel, Docker, or local development.
prev_url: /guide/
prev_title: The guide
next_url: /configuration/
next_title: Environment Reference
---


## Vercel (recommended, free)

1. Click **Deploy with Vercel** in the [README](https://github.com/TheAceOfficials/SpatialPosters#quick-install) and import the repository.
2. Connect **Upstash Redis** from Vercel Integrations — this stores settings, mappings and sync data.
3. Set `SPATIALPOSTERS_TMDB_KEY` (free from [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api)).
4. Optional but recommended: add an external storage provider (ImageKit, Cloudinary, ImgBB or Cloudflare R2) so rendered posters serve from cache instead of re-rendering — see [Storage & CPU]({{ '/storage-cpu/' | relative_url }}).
5. Optional: set `SPATIALPOSTERS_ADMIN_PIN` to lock settings to the instance owner.

## Docker

```bash
git clone https://github.com/TheAceOfficials/SpatialPosters.git
cd SpatialPosters
docker compose up -d
```

## Local development

Node.js 18+ (20+ recommended):

```bash
git clone https://github.com/TheAceOfficials/SpatialPosters.git
cd SpatialPosters
npm install
cp .env.example .env.local   # set SPATIALPOSTERS_TMDB_KEY
npm run dev                  # http://localhost:3000
```

## Environment variables

Only the essentials are needed to start; everything else unlocks a feature:

| Variable | Purpose |
| :--- | :--- |
| `SPATIALPOSTERS_TMDB_KEY` | TMDB API key (artwork, logos, metadata) |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Upstash Redis (settings & mappings storage) |
| `IMAGEKIT_PRIVATE_KEY` / `IMAGEKIT_URL_ENDPOINT` | ImageKit poster storage |
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | Cloudinary poster storage |
| `IMGBB_API_KEY` | ImgBB poster storage |
| `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` | Cloudflare R2 poster storage |
| `SPATIALPOSTERS_ADMIN_PIN` | Lock settings to the instance owner |
| `SPATIALPOSTERS_TVDB_API_KEY` | TVDB season ordering (optional) |
| `SPATIALPOSTERS_MDBLIST_KEY` | MDBList aggregated ratings (optional) |

The complete reference, including render-pipeline and rate-limit tuning, is in the [Environment Reference]({{ '/configuration/' | relative_url }}). Never commit real keys — set them in your host's environment settings.
