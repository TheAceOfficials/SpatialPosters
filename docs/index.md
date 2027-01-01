---
title: Home
permalink: /
description: SpatialPosters — dynamic poster studio and artwork engine for Stremio, Jellyfin, Plex and Emby, by The Ace.
---

<section class="home-hero">
  <p class="eyebrow">SpatialPosters · by The Ace</p>
  <h1>Every poster.<br>Perfectly yours.</h1>
  <div class="hero-row">
    <p class="lede">Clean, studio-grade posters for Stremio, Jellyfin, Plex and Emby — textless artwork, title logos, trend and quality badges, rendered once and served fast.</p>
    <div class="hero-ctas">
      <a class="btn-primary" href="{{ '/installation/' | relative_url }}">Install in minutes</a>
      <a class="btn-ghost" href="{{ '/features/' | relative_url }}">Read the guide</a>
    </div>
  </div>
  <div class="poster-stage" aria-label="Example posters rendered by SpatialPosters">
    <img src="https://raw.githubusercontent.com/TheAceOfficials/SpatialPosters/master/public/Screen/poster1.jpg" alt="Example rendered poster">
    <img src="https://raw.githubusercontent.com/TheAceOfficials/SpatialPosters/master/public/Screen/poster2.jpg" alt="Example rendered poster">
    <img src="https://raw.githubusercontent.com/TheAceOfficials/SpatialPosters/master/public/Screen/poster3.jpg" alt="Example rendered poster">
    <img src="https://raw.githubusercontent.com/TheAceOfficials/SpatialPosters/master/public/Screen/poster4.jpg" alt="Example rendered poster">
    <img src="https://raw.githubusercontent.com/TheAceOfficials/SpatialPosters/master/public/Screen/poster5.jpg" alt="Example rendered poster">
  </div>
</section>

<section class="home-section">
  <p class="eyebrow">Only in SpatialPosters</p>
  <h2>Built beyond the engine.</h2>
  <p class="section-lede">SpatialPosters is a fork of Pictorium with its own exclusive features, designed and built for this project.</p>
  <div class="bento">
    <article class="bento-card bento-wide">
      <h3>Real quality from your own library</h3>
      <p>Pair with NoxMedia once and posters carry the actual quality of your files — 4K, Dolby Vision, HDR — detected from your library, not guessed from a stream list.</p>
      <a class="card-link" href="{{ '/noxmedia-sync/' | relative_url }}">How pairing works →</a>
    </article>
    <article class="bento-card">
      <h3>Trend badges that match the poster</h3>
      <p>Ranking and category tabs take a muted accent from each poster's own artwork, with per-category toggles.</p>
    </article>
    <article class="bento-card">
      <h3>Smart logo placement</h3>
      <p>Title logos stay clear of faces, and when no logo exists a clean text wordmark takes its place.</p>
    </article>
    <article class="bento-card">
      <h3>Universal custom poster URL</h3>
      <p>Paste any direct image URL and use it as a poster's artwork — not limited to one source.</p>
    </article>
    <article class="bento-card">
      <h3>Quality &amp; audio indicators</h3>
      <p>Resolution and format badges you can tweak per title, right in the editor.</p>
    </article>
    <article class="bento-card">
      <h3>Accent &amp; top-edge colours</h3>
      <p>Auto-detected from the artwork, repaired and tuned in this fork so badges sit naturally on every poster.</p>
    </article>
    <article class="bento-card bento-wide">
      <h3>Fast by design, free to run</h3>
      <p>Posters render once, upload to image storage, and repeat views are served from cache — so a free-tier deployment stays comfortably within its limits.</p>
      <a class="card-link" href="{{ '/storage-cpu/' | relative_url }}">Storage &amp; CPU →</a>
    </article>
  </div>
</section>

<section class="home-section noxmedia-panel">
  <p class="eyebrow">The exclusive connection</p>
  <h2>Your library knows.<br>Now your posters do too.</h2>
  <p class="section-lede">NoxMedia and SpatialPosters are both built by The Ace, so they talk to each other. Pair them with a one-time code and real quality syncs across — and it keeps working from the last sync even when your server is off.</p>
  <ol class="steps">
    <li><strong>Pair once.</strong><span>Enter the pairing code from SpatialPosters settings into NoxMedia.</span></li>
    <li><strong>Quality syncs.</strong><span>Only title IDs and quality are shared — never files, channels or keys.</span></li>
    <li><strong>Detect &amp; tweak.</strong><span>In the editor, one tap fills resolution and format. Adjust anything, then save.</span></li>
  </ol>
  <a class="btn-primary" href="{{ '/noxmedia-sync/' | relative_url }}">Set up NoxMedia sync</a>
</section>

<section class="home-section">
  <p class="eyebrow">How it works</p>
  <h2>Deploy. Connect. Browse.</h2>
  <ol class="steps">
    <li><strong>Deploy your own.</strong><span>One click on Vercel's free tier, or run it with Docker.</span></li>
    <li><strong>Connect your apps.</strong><span>Stremio, Jellyfin, Plex or Emby point at your instance.</span></li>
    <li><strong>Posters render themselves.</strong><span>Artwork, logos and badges are composed, cached and served fast.</span></li>
  </ol>
</section>

<section class="home-cta">
  <h2>Your posters,<br>finally finished.</h2>
  <p>Free to deploy, open source, and yours to customise.</p>
  <div class="hero-ctas cta-center">
    <a class="btn-primary" href="{{ '/installation/' | relative_url }}">Install SpatialPosters</a>
    <a class="btn-ghost" href="https://github.com/TheAceOfficials/SpatialPosters">View on GitHub</a>
  </div>
</section>

<p class="home-attribution">SpatialPosters is a fork of <a href="https://github.com/Eful97/Pictorium">Pictorium</a> by Eful97 — full credit for the original engine belongs to its author and contributors. Licensed under AGPL-3.0.</p>
