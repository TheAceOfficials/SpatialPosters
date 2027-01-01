---
title: Environment Reference
permalink: /configuration/
chapter: 2
group: Getting started
description: Every environment variable, what it does, and which ones matter.
standfirst: The complete environment variable reference for storage, sync, and tuning.
prev_url: /installation/
prev_title: Installation
next_url: /features/
next_title: Exclusive Features
---


## ⚙️ Environment Variables Reference

Below is the complete reference of environment variables supported by SpatialPosters:

### 🌟 Recommended Cloud Storage Setup

> [!TIP]
> **Cloudinary vs ImgBB Recommendation**:
> We strongly recommend setting up **Cloudinary** (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`). 
> - **Why Cloudinary?**: Offers a generous 25GB free tier, automatic WebP/AVIF next-gen format compression, instant global CDN delivery, and reduces Vercel CPU execution time to zero for cached posters.
> - **ImageKit**: Forever Free with no credit card (3GB storage, 20GB/mo bandwidth, upload API not rate-limited). First priority when configured (`IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_URL_ENDPOINT` from the ImageKit dashboard under Developer options → API keys).
> - **ImgBB**: 100% free alternative with no credit card required (`IMGBB_API_KEY`); note the free API enforces an unpublished upload rate limit, so it is used as fallback when ImageKit/Cloudinary are configured.
> - **Cloudflare R2**: Ideal for S3-compatible persistent cache storage (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`).

| Variable Name | Type | Description | Default / Example |
| :--- | :--- | :--- | :--- |
| **`SPATIALPOSTERS_TMDB_KEY`** | Optional | Fallback TMDB v3 API key for single-user instance | `your_tmdb_v3_key` |
| **`SPATIALPOSTERS_MDBLIST_KEY`** | Optional | MDBList API key for aggregated rating scores | `your_mdblist_key` |
| **`SPATIALPOSTERS_TVDB_API_KEY`** | Optional | TVDB API key for TV show season orderings | `your_tvdb_key` |
| **`CLOUDINARY_CLOUD_NAME`** | Recommended | Cloudinary Cloud Name for persistent CDN uploads | `your_cloud_name` |
| **`CLOUDINARY_API_KEY`** | Recommended | Cloudinary API Key | `your_api_key` |
| **`CLOUDINARY_API_SECRET`** | Recommended | Cloudinary API Secret | `your_api_secret` |
| **`CLOUDINARY_URL`** | Alternative | Alternative single string format for Cloudinary | `cloudinary://key:secret@cloudname` |
| **`IMAGEKIT_PRIVATE_KEY`** | Optional | ImageKit private API key (server-side uploads) | `your_imagekit_private_key` |
| **`IMAGEKIT_PUBLIC_KEY`** | Optional | ImageKit public API key | `your_imagekit_public_key` |
| **`IMAGEKIT_URL_ENDPOINT`** | Optional | ImageKit URL endpoint | `https://ik.imagekit.io/your_imagekit_id` |
| **`IMGBB_API_KEY`** | Optional | ImgBB API key for free image hosting | `your_imgbb_api_key` |
| **`R2_ACCOUNT_ID`** | Optional | Cloudflare R2 Account ID for S3 persistent cache | `your_cloudflare_account_id` |
| **`R2_ACCESS_KEY_ID`** | Optional | Cloudflare R2 Access Key ID | `your_r2_access_key_id` |
| **`R2_SECRET_ACCESS_KEY`** | Optional | Cloudflare R2 Secret Access Key | `your_r2_secret_access_key` |
| **`R2_BUCKET_NAME`** | Optional | Cloudflare R2 Bucket Name | `spatialposters` |
| **`KV_REST_API_URL`** | Optional | Upstash Redis REST API URL for KV store | `https://xxx.upstash.io` |
| **`KV_REST_API_TOKEN`** | Optional | Upstash Redis REST API Token | `your_upstash_token` |
| **`SPATIALPOSTERS_ADMIN_PIN`** | Optional | Set Admin Password/PIN to lock instance settings (only owner can modify) | `mysecret2026` |
| **`SPATIALPOSTERS_PUBLIC_INSTANCE`** | Optional | Set to `1` to enable public multi-user instance mode | `1` |
| **`SPATIALPOSTERS_ADMIN_TOKEN`** | Optional | Secret PIN/Token for protecting admin API routes | `supersecret` |
| **`SPATIALPOSTERS_DATA_DIR`** | Optional | Path to local persistent data storage directory | `/data` |

---

### 🛡️ Admin Password Protection (`SPATIALPOSTERS_ADMIN_PIN`)

SpatialPosters features owner-only password protection to prevent unauthorized users from tampering with your self-hosted instance's settings.

> [!NOTE]
> **How Password Protection Works:**
> - **Default Unlocked Mode (No Env Set)**: If `SPATIALPOSTERS_ADMIN_PIN` (or `SPATIALPOSTERS_SITE_PASSWORD`) is **not set**, SpatialPosters runs completely open and unlocked. First-time visitors will **never** be prompted for a password or PIN setup.
> - **Owner Controlled Protection (Env Set)**: To lock your studio workspace, set `SPATIALPOSTERS_ADMIN_PIN=your_secret_password` in your Vercel / server environment variables. Only you as the instance owner control access—no visitor can ever overwrite or set a random PIN!
> - **Session Persistence**: Entering the correct password grants a secure **30-day session cookie**, saving you from re-entering your password on every visit.

---
