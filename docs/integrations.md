---
title: Integrations
permalink: /integrations/
---

# Integrations

## 📺 Ecosystem Integration Guide

### 1️⃣ Stremio Addon Integration
1. Open SpatialPosters and configure your desired default poster styling in **Settings**.
2. Click **Install Hub** or copy your manifest URL:
   ```text
   https://<your-domain>/c/<config_token>/manifest.json
   ```
3. Paste the URL into **Stremio** search bar to install SpatialPosters as an active catalog & artwork provider.

### 2️⃣ Jellyfin & Plex Media Server Integration
SpatialPosters exposes direct image endpoints that can be integrated into Jellyfin, Plex, or Emby:
```text
https://<your-domain>/api/poster/movie/<tmdbId>
https://<your-domain>/api/poster/tv/<tmdbId>
```
* **Jellyfin**: Edit Metadata ➔ Images ➔ Enter the poster API URL or saved Cloudinary image URL.
* **Plex**: Edit Poster ➔ Enter custom URL.

---
