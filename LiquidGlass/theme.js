// LiquidGlass for Spicetify
// - Blurred, slowly rotating copies of the current cover art behind the app
// - Full-screen cinema: cover card + progress, Apple Music style
// - Sharper cover images, artist header fade, glass menus
// Canvas mirroring is kept but switched off (CANVAS below): it was too heavy
// on most GPUs. Spicy Lyrics handles video backgrounds better.
(function liquidGlass() {
  if (!(window.Spicetify && Spicetify.Player && Spicetify.Player.addEventListener && document.body)) {
    setTimeout(liquidGlass, 300);
    return;
  }

  const body = document.body;
  const bd = document.createElement("div");
  bd.id = "lg-backdrop";
  bd.innerHTML =
    '<div class="lg-stage"><i></i><i></i><i></i></div>' +
    '<div class="lg-stage"><i></i><i></i><i></i></div>' +
    '<video id="lg-video" muted loop playsinline disablepictureinpicture></video>' +
    '<div class="lg-tint"></div>';
  body.prepend(bd);
  const stages = bd.querySelectorAll(".lg-stage");
  const video = bd.querySelector("#lg-video");
  let front = 0;

  const meta = () => {
    const d = Spicetify.Player.data;
    const it = d && (d.item || d.track);
    return (it && it.metadata) || {};
  };
  const coverUrl = (m) => {
    let u = m.image_xlarge_url || m.image_large_url || m.image_url;
    if (u && u.startsWith("spotify:image:")) u = "https://i.scdn.co/image/" + u.slice(14);
    return u || null;
  };
  const trackUri = () => {
    const d = Spicetify.Player.data;
    const it = d && (d.item || d.track);
    return it && it.uri;
  };

  // ---- Cover art: cross-fade the blurred blobs ----
  let currentArt = null;
  function updateArt() {
    const u = coverUrl(meta());
    if (u === currentArt) return;
    currentArt = u;
    const css = u ? `url("${u}")` : "none";
    const img = new Image();
    img.onload = img.onerror = () => {
      const back = stages[1 - front];
      back.querySelectorAll("i").forEach((i) => (i.style.backgroundImage = css));
      back.classList.add("lg-front");
      stages[front].classList.remove("lg-front");
      front = 1 - front;
    };
    if (u) img.src = u; else img.onload();
    measure(u);
  }
  // Bright covers (white, grey, yellow): mark the body so user.css can make
  // the TEXT stronger. The background itself stays exactly as bright.
  function measure(u) {
    if (!u) { body.classList.remove("lg-bright"); return; }
    const m = new Image();
    m.crossOrigin = "anonymous";
    m.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = 12;
        const g = c.getContext("2d"); g.drawImage(m, 0, 0, 12, 12);
        const d = g.getImageData(0, 0, 12, 12).data; let L = 0;
        for (let k = 0; k < d.length; k += 4) L += 0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2];
        body.classList.toggle("lg-bright", L / (144 * 255) > 0.5);
      } catch (e) { body.classList.remove("lg-bright"); }
    };
    m.src = u;
  }

  // ---- Full-screen "Now Playing" card (Apple Music style) ----
  // Shown in full-screen cinema (no lyrics, no music video): sharp cover card,
  // progress bar, title + artist over the Canvas / moving cover.
  const hiRes = (u) => u && u.replace(/ab67616d0000(b273|1e02|4851)/, "ab67616d000082c1");
  const np = document.createElement("div");
  np.id = "lg-np";
  np.innerHTML =
    '<div class="lg-np-art"><img alt=""></div>' +
    '<div class="lg-np-bar"><i></i></div>' +
    '<div class="lg-np-times"><span></span><span></span></div>' +
    '<div class="lg-np-title"></div><div class="lg-np-artist"></div>';
  body.append(np);
  const npImg = np.querySelector("img"), npFill = np.querySelector(".lg-np-bar i");
  const [npCur, npLeft] = np.querySelectorAll(".lg-np-times span");
  npImg.onerror = () => { if (currentArt && npImg.src !== currentArt) npImg.src = currentArt; };
  function npInfo() {
    const m = meta();
    np.querySelector(".lg-np-title").textContent = m.title || "";
    np.querySelector(".lg-np-artist").textContent = m.artist_name || "";
    const hr = hiRes(currentArt);
    if (hr && npImg.dataset.art !== currentArt) { npImg.dataset.art = currentArt; npImg.src = hr; }
  }
  const mmss = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  let npLoop = 0;
  function npFrame() {
    if (!body.classList.contains("lg-full")) { npLoop = 0; return; }
    const pos = Spicetify.Player.getProgress() || 0, dur = Spicetify.Player.getDuration() || 1;
    npFill.style.transform = "scaleX(" + Math.min(pos / dur, 1) + ")";
    npCur.textContent = mmss(pos);
    npLeft.textContent = "-" + mmss(dur - pos);
    npLoop = requestAnimationFrame(npFrame);
  }

  // Spotify's own big cover images: ask for the full-resolution file
  function sharpenCovers() {
    document.querySelectorAll('img[src*="ab67616d00001e02"], img[src*="ab67616d0000b273"]').forEach((img) => {
      if (img.closest("#lg-np") || img.getBoundingClientRect().width < 280) return;
      if (img.dataset.lgTried) return;
      const hr = hiRes(img.src);
      if (hr === img.src) return;
      img.dataset.lgTried = "1";
      // some albums have no full-size file: go back to Spotify's own image
      const orig = img.src, origSet = img.getAttribute("srcset");
      img.addEventListener("error", () => {
        if (origSet) img.setAttribute("srcset", origSet);
        img.src = orig;
      }, { once: true });
      if (origSet) img.removeAttribute("srcset");
      img.src = hr;
    });
  }

  // ---- Canvas ----
  // Spotify's built-in browser can't decode Canvas files (no MP4/H.264), but
  // Spotify's own Canvas player can. Whenever that player is running (Now
  // Playing panel, or cinema's Canvas view) we copy its live picture, and
  // record one loop as WebM (which this browser CAN play). The recorded loop
  // then keeps playing behind cinema mode and lyrics after Spotify's player
  // has gone. Clips live in memory only (last 15 songs).
  const clips = {}, clipOrder = [];
  let recording = null;
  const recMime = window.MediaRecorder &&
    ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));

  function spotifyCanvasVideo() {
    return [...document.querySelectorAll("video")].find((v) =>
      v.id !== "lg-video" && v.loop && v.videoWidth > 0 && v.videoHeight >= v.videoWidth * 0.9 && !v.paused);
  }
  function videoOnly(src) {
    return new MediaStream(src.captureStream().getVideoTracks());
  }
  function record(src, uri) {
    if (!recMime || recording || clips[uri]) return;
    let stream;
    try { stream = videoOnly(src); } catch (e) { return; }
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: recMime, videoBitsPerSecond: 16000000 });
    recording = { uri, rec, discard: false };
    const job = recording;
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      recording = null;
      if (job.discard || !chunks.length) return;
      clips[uri] = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
      clipOrder.push(uri);
      while (clipOrder.length > 15) {
        const old = clipOrder.shift();
        URL.revokeObjectURL(clips[old]);
        delete clips[old];
      }
      tick();
    };
    rec.start(500);
    const len = Math.min(Math.max(isFinite(src.duration) && src.duration > 0 ? src.duration : 8, 3), 12);
    setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, len * 1000);
  }

  // which picture the background video shows: a recorded clip, Spotify's live
  // player, or nothing
  let source = null, liveEl = null, videoReady = false;
  video.addEventListener("playing", () => { videoReady = true; tick(); });
  ["emptied", "error", "abort"].forEach((e) => video.addEventListener(e, () => { videoReady = false; }));
  function setSource(next, live) {
    if (next === source && (next !== "live" || liveEl === live)) return;
    source = next;
    videoReady = false;
    if (next === "live") {
      try { video.removeAttribute("src"); video.srcObject = videoOnly(live); liveEl = live; }
      catch (e) { source = null; liveEl = null; }
    } else if (next) {
      video.srcObject = null; liveEl = null; video.src = next;
    } else {
      video.srcObject = null; liveEl = null; video.removeAttribute("src"); video.load();
    }
  }

  // ---- Modes: cinema / lyrics / canvas ----
  const setMode = (cls, on) => body.classList.toggle(cls, !!on);
  let hidden = [];
  const hide = (el) => { if (!el.classList.contains("lg-cover-hide")) { el.classList.add("lg-cover-hide"); hidden.push(el); } };
  function unhideCovers() {
    hidden.forEach((el) => el.classList.remove("lg-cover-hide"));
    hidden = [];
  }
  function hideCovers(cinema) {
    if (!currentArt) return;
    const id = currentArt.slice(-24); // image hash is the same across sizes
    cinema.querySelectorAll("img").forEach((img) => {
      if (!img.src.includes(id) || img.closest("#SpicyLyricsPage") || img.getBoundingClientRect().width < 200) return;
      let el = img;
      const w = img.getBoundingClientRect().width;
      for (let n = 0; n < 4 && el && el !== cinema; n++) {
        if (Math.abs(el.getBoundingClientRect().width - w) > 6) break;
        hide(el);
        el = el.parentElement;
      }
    });
  }
  // lyrics VIEW open: big lyric lines on screen (the small lyrics card under
  // the cover in cinema uses small text, so it doesn't count)
  function lyricsOpen() {
    for (const l of document.querySelectorAll(".lyrics-lyricsContent-text")) {
      const r = l.getBoundingClientRect();
      if (r.height && r.bottom > 0 && r.top < innerHeight && parseFloat(getComputedStyle(l).fontSize) >= 24) return true;
    }
    return false;
  }

  function tick() {
    const cinema = document.querySelector(".Root__cinema-view");
    const inCinema = !!cinema && cinema.offsetWidth > 0;
    const lyrics = lyricsOpen();
    const uri = trackUri();
    const CANVAS = false;
    const live = CANVAS ? spotifyCanvasVideo() : null;
    if (CANVAS && live && uri) record(live, uri);
    // a real music video only counts while it is actually playing
    const musicVideo = inCinema && [...cinema.querySelectorAll("video")].some((v) =>
      v !== live && v.videoWidth > 0 && !v.paused && !v.loop);

    const want = (inCinema || lyrics) && !musicVideo;
    // live picture first (sharpest, no re-encoding); the recorded loop when Spotify's player is gone
    setSource(want && CANVAS ? (live ? "live" : (clips[uri] || null)) : null, live);
    const showVideo = !!source && videoReady;

    if (source) {
      if (Spicetify.Player.isPlaying()) { if (video.paused) video.play().catch(() => {}); }
      else if (!video.paused) video.pause();
    }

    // Hide the right panel when cinema mode is drawn over it (it's see-through)
    const fullscreen = !!document.fullscreenElement || !!document.querySelector(".fullscreen");
    const overlap = (el, minW, minH, maxShare, evenFullscreen) => {
      if (!inCinema || (fullscreen && !evenFullscreen) || !el) return false;
      const a = cinema.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || b.width > innerWidth * maxShare) return false;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return ox > b.width * minW && oy > b.height * minH;
    };
    setMode("lg-hide-side", overlap(document.querySelector(".Root__right-sidebar"), 0.8, 0.5, 0.6, true));
    setMode("lg-hide-nav", inCinema);
    setMode("lg-cinema", inCinema);
    setMode("lg-musicvideo", musicVideo);
    setMode("lg-lyrics", lyrics);
    setMode("lg-canvas", showVideo);

    // only in full screen does the video replace the cover; normal cinema keeps it
    const cinemaFull = inCinema && (cinema.classList.contains("K0fxnHXUmhClOuLEYs6w") || !!document.fullscreenElement);
    // Spicy Lyrics open: it draws its own cover + background, so leave it alone
    const spicy = !!document.querySelector("#SpicyLyricsPage");
    const full = cinemaFull && !lyrics && !musicVideo && !spicy;
    setMode("lg-full", full);
    if (full) { npInfo(); if (!npLoop) npLoop = requestAnimationFrame(npFrame); }
    sharpenCovers();
    if (full) {
      hideCovers(cinema);
      // Spotify's own Canvas in cinema keeps playing (we copy it) but hidden
      if (live && cinema.contains(live)) hide(live);
    } else if (hidden.length) unhideCovers();
  }

  Spicetify.Player.addEventListener("songchange", () => {
    if (recording) { recording.discard = true; try { recording.rec.stop(); } catch (e) {} }
    unhideCovers();
    updateArt();
    setTimeout(tick, 400);
  });
  Spicetify.Player.addEventListener("onplaypause", tick);
  updateArt();
  setTimeout(updateArt, 1500);
  setInterval(tick, 700);
  // react at once when cinema / full screen opens or closes, instead of
  // waiting for the next 700 ms check (that delay made the playlist pop back late)
  let lastCinema = null, mq = 0;
  new MutationObserver(() => {
    if (mq) return;
    mq = requestAnimationFrame(() => {
      mq = 0;
      const c = !!document.querySelector(".Root__cinema-view");
      if (c !== lastCinema) {
        if (lastCinema && !c) fadeBackIn();
        lastCinema = c; tick(); setTimeout(tick, 120); setTimeout(tick, 400);
      }
    });
  }).observe(document.body, { childList: true, subtree: true });
  // Leaving cinema/full screen: Spotify rebuilds the page behind it, which
  // pops in piece by piece. Hide the page until most of it has drawn
  // (or 2.5 s), then fade it in as one.
  function fadeBackIn() {
    body.classList.add("lg-return");
    const start = performance.now();
    (function wait() {
      const page = document.querySelector(".Root__main-view .main-view-container__scroll-node-child");
      const filled = page && page.offsetHeight > innerHeight * 0.7;
      if (filled || performance.now() - start > 1000) {
        requestAnimationFrame(() => body.classList.remove("lg-return"));
      } else setTimeout(wait, 80);
    })();
  }
  document.addEventListener("fullscreenchange", () => { tick(); setTimeout(tick, 150); });
  addEventListener("resize", () => setTimeout(tick, 60));
})();


// Pause the moving backdrop while the window resizes (full screen on/off),
// so the GPU isn't redrawing the big blur mid-animation.
(function lgResize() {
  let t;
  addEventListener("resize", () => {
    document.body.classList.add("lg-resizing");
    clearTimeout(t);
    t = setTimeout(() => document.body.classList.remove("lg-resizing"), 450);
  });
})();

// Search dropdown under the top bar: find it (it has no stable name) and
// tag it so user.css can give it Liquid Glass.
(function lgSearchPopover() {
  function scan() {
    const nav = document.querySelector(".Root__globalNav");
    if (!nav) return;
    const navBottom = nav.getBoundingClientRect().bottom;
    nav.querySelectorAll("div, section, ul").forEach((el) => {
      if (el.classList.contains("lg-pop")) return;
      const cs = getComputedStyle(el);
      if (cs.position !== "absolute" && cs.position !== "fixed") return;
      const r = el.getBoundingClientRect();
      if (r.height > 120 && r.width > 200 && r.top >= navBottom - 24) el.classList.add("lg-pop");
    });
  }
  ["focusin", "input", "click"].forEach((e) => document.addEventListener(e, () => setTimeout(scan, 60), true));
  setInterval(scan, 1500);
})();

// Spicy Lyrics: controls only while the mouse moves over the cover,
// gone 1.4 s after it stops (or as soon as it leaves the cover).
(function lgSpicyControls() {
  let t;
  const off = () => document.body.classList.remove("lg-sl-ui");
  document.addEventListener("mousemove", (e) => {
    const box = e.target.closest && e.target.closest("#SpicyLyricsPage .NowBar");
    clearTimeout(t);
    if (!box) { off(); return; }
    document.body.classList.add("lg-sl-ui");
    t = setTimeout(off, 1400);
  }, { passive: true });
  document.addEventListener("mouseleave", off);
})();

// Spicy Lyrics: "+" next to the song title -> Liquid Glass menu of your
// playlists (and Liked Songs); one click adds the current song.
(function lgAddToPlaylist() {
  if (!(window.Spicetify && Spicetify.Platform && Spicetify.Player)) { setTimeout(lgAddToPlaylist, 500); return; }
  const P = Spicetify.Platform;
  const img = (u) => (u && u.startsWith("spotify:image:") ? "https://i.scdn.co/image/" + u.slice(14) : u || "");
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const note = (m, err) => Spicetify.showNotification && Spicetify.showNotification(m, !!err);
  const track = () => { const d = Spicetify.Player.data; const it = d && (d.item || d.track); return it && it.uri; };

  async function playlists() {
    const out = [];
    const walk = (items) => (items || []).forEach((it) => {
      if (it.type === "folder") walk(it.items);
      else if (it.type === "playlist" && (it.isOwnedBySelf !== false || it.isCollaborative)) out.push(it);
    });
    walk((await P.RootlistAPI.getContents()).items);
    return out;
  }
  async function addTo(pl, uri) {
    try { await P.PlaylistAPI.add(pl, [uri], { after: "end" }); }
    catch (e) {
      await Spicetify.CosmosAsync.post("sp://core-playlist/v1/playlist/" + pl + "/add", { operation: "add", uris: [uri], after: "end" });
    }
  }

  window.lgAddApi = { playlists, addTo, like: (uri) => P.LibraryAPI.add({ uris: [uri] }), img, esc };
  let menu = null;
  const close = () => { if (menu) { menu.remove(); menu = null; } };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.addEventListener("mousedown", (e) => { if (menu && !menu.contains(e.target) && !e.target.closest("#lg-add-btn")) close(); }, true);

  async function open(btn) {
    if (menu) return close();
    const uri = track();
    if (!uri) return;
    menu = document.createElement("div");
    menu.id = "lg-add-menu";
    menu.innerHTML = '<div class="lg-add-head">Add to playlist</div><div class="lg-add-list"><div class="lg-add-empty">Loading…</div></div>';
    document.body.append(menu);
    const r = btn.getBoundingClientRect();
    menu.style.left = Math.min(r.left, innerWidth - 300) + "px";
    menu.style.top = Math.min(r.bottom + 8, innerHeight - 380) + "px";
    let list;
    try { list = await playlists(); } catch (e) { list = []; }
    if (!menu) return;
    const rows = ['<button class="lg-add-row" data-liked="1"><span class="lg-add-art lg-add-liked">♥</span><span>Liked Songs</span></button>']
      .concat(list.map((p) => '<button class="lg-add-row" data-uri="' + esc(p.uri) + '"><span class="lg-add-art" style="background-image:url(&quot;' +
        esc(img(p.images && p.images[0] && p.images[0].url)) + '&quot;)"></span><span>' + esc(p.name) + "</span></button>"));
    menu.querySelector(".lg-add-list").innerHTML = rows.join("");
    menu.querySelectorAll(".lg-add-row").forEach((row) => row.addEventListener("click", async () => {
      const name = row.textContent.replace("♥", "").trim();
      close();
      try {
        if (row.dataset.liked) await P.LibraryAPI.add({ uris: [uri] });
        else await addTo(row.dataset.uri, uri);
        note("Added to " + name);
      } catch (e) { note("Couldn't add to " + name, true); }
    }));
  }

  // keep the button in Spicy Lyrics' title block (it re-renders on song change)
  setInterval(() => {
    const md = document.querySelector("#SpicyLyricsPage .NowBar .Metadata");
    if (!md || md.querySelector("#lg-add-btn")) return;
    const b = document.createElement("button");
    b.id = "lg-add-btn";
    b.title = "Add to playlist";
    b.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M8 2.5v11M2.5 8h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>';
    b.addEventListener("click", (e) => { e.stopPropagation(); open(b); });
    md.append(b);
  }, 800);
})();

// Artist hero photo: fade it out as the page scrolls (user.css reads --lg-hero)
(function lgHeroScroll() {
  let raf = 0, top = 0;
  document.addEventListener("scroll", (e) => {
    const el = e.target;
    if (!(el instanceof Element) || !el.closest(".Root__main-view")) return;
    top = el.scrollTop;
    // pause the moving background while scrolling: frees the GPU so rows draw in time
    document.body.classList.add("lg-scrolling");
    clearTimeout(lgHeroScroll.t);
    lgHeroScroll.t = setTimeout(() => document.body.classList.remove("lg-scrolling"), 180);
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      document.body.style.setProperty("--lg-hero", Math.max(0, 1 - top / 380).toFixed(3));
    });
  }, true);
})();
// new page opens at the top: show the hero again
(function lgHeroReset() {
  const H = window.Spicetify && Spicetify.Platform && Spicetify.Platform.History;
  if (!H) { setTimeout(lgHeroReset, 500); return; }
  H.listen(() => document.body.style.setProperty("--lg-hero", "1"));
})();

// Miniplayer button (player bar, bottom right): an Apple Music-style mini
// player. Artwork fills the window; controls show while the mouse is over it
// (and 2.5 s after). Drag the top strip to move it; drag any window edge to
// reshape it freely (the edges are left to Windows so resizing feels native).
(function lgMiniPlayer() {
  if (!(window.Spicetify && Spicetify.Player && Spicetify.Player.addEventListener)) { setTimeout(lgMiniPlayer, 500); return; }
  if (!window.documentPictureInPicture) return;

  const icons = {
    prev: '<svg viewBox="0 0 24 24"><path d="M11 12 20 6v12zM3 12l8-6v12z" fill="currentColor"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M13 12 4 18V6zm8 0-8 6V6z" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    add: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  };
  const css = `
    *{box-sizing:border-box;margin:0}
    html,body{height:100%;overflow:hidden;background:#000;color:#fff;
      font-family:"Segoe UI Variable Display","Segoe UI Variable","Segoe UI",system-ui,sans-serif;user-select:none}
    .bg{position:fixed;inset:-20%;background:center/cover;filter:blur(30px) saturate(1.6) brightness(.6)}
    .art{position:fixed;inset:0;display:grid;place-items:center}
    .art img{width:100%;height:100%;object-fit:contain;transition:filter .3s}
    body.show .art img{filter:brightness(.8)}
    .drag{position:fixed;top:8px;left:8px;right:8px;bottom:var(--ctl,104px);-webkit-app-region:drag;app-region:drag;z-index:2}
    body.menu-open .drag{display:none}
    .drag:after{content:"";position:absolute;left:50%;top:2px;width:38px;height:5px;margin-left:-19px;border-radius:3px;
      background:rgba(255,255,255,.55);opacity:0;transition:opacity .25s}
    body.show .drag:after{opacity:1}
    button,.bar,.menu,.ov{-webkit-app-region:no-drag;app-region:no-drag}
    .ov{position:fixed;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:0 14px 12px;
      background:linear-gradient(to bottom,rgba(0,0,0,.45),transparent 28%,transparent 42%,rgba(0,0,0,.75));
      opacity:0;transition:opacity .3s ease}
    body.show .ov,body.paused .ov{opacity:1}
    .x{position:fixed;top:8px;left:8px;width:26px;height:26px;padding:6px;z-index:3;opacity:0;transition:opacity .3s,background .2s;
      background:rgba(40,40,44,.5);backdrop-filter:blur(20px) saturate(180%);border:.5px solid rgba(255,255,255,.22)}
    body.show .x{opacity:1}
    .x:hover{background:rgba(60,60,66,.65)}
    .x svg{width:100%;height:100%}
    .title{font-size:14px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 8px rgba(0,0,0,.4)}
    .artist{font-size:12px;font-weight:500;color:rgba(255,255,255,.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px}
    .scrub{display:flex;align-items:center;gap:8px;margin-top:9px;font-size:10px;font-weight:600;color:rgba(255,255,255,.6);font-variant-numeric:tabular-nums}
    .bar{flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden;cursor:pointer;transition:height .15s}
    .bar:hover{height:6px}
    .bar i{display:block;height:100%;background:rgba(255,255,255,.9);transform-origin:left;transform:scaleX(0)}
    .ctl{position:relative;display:flex;justify-content:center;align-items:center;gap:22px;margin-top:6px}
    button{border:0;background:none;color:#fff;cursor:pointer;display:grid;place-items:center;padding:4px;border-radius:50%;transition:transform .12s,background .2s}
    button:active{transform:scale(.88)}
    .ctl button svg{width:24px;height:24px;filter:drop-shadow(0 1px 6px rgba(0,0,0,.35))}
    .ctl .pp svg{width:34px;height:34px}
    .ctl .ad{position:absolute;right:0;width:30px;height:30px;padding:6px;background:rgba(255,255,255,.14);border:.5px solid rgba(255,255,255,.22);backdrop-filter:blur(20px)}
    .ctl .ad svg{width:100%;height:100%}
    .menu{position:fixed;left:10px;right:10px;bottom:10px;max-height:calc(100% - 50px);display:flex;flex-direction:column;padding:6px;
      border-radius:16px;background:rgba(30,30,34,.72);backdrop-filter:blur(40px) saturate(200%);border:.5px solid rgba(255,255,255,.18);
      box-shadow:inset 0 1px 0 rgba(255,255,255,.15),0 16px 40px rgba(0,0,0,.5);z-index:5;
      opacity:0;transform:translateY(8px) scale(.98);pointer-events:none;transition:opacity .18s,transform .22s cubic-bezier(.2,.8,.2,1)}
    .menu.open{opacity:1;transform:none;pointer-events:auto}
    .menu .hd{font-size:11px;font-weight:600;color:rgba(255,255,255,.55);padding:4px 8px 6px}
    .menu .ls{overflow-y:auto;scrollbar-width:none}
    .menu .row{display:flex;align-items:center;gap:9px;width:100%;padding:5px 6px;border-radius:10px;font:500 13px inherit;color:#fff;text-align:left;justify-content:flex-start}
    .menu .row:hover{background:rgba(255,255,255,.12)}
    .menu .row span:last-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .menu .th{flex:none;width:28px;height:28px;border-radius:6px;background:rgba(255,255,255,.1) center/cover}
    .menu .lk{display:grid;place-items:center;background:linear-gradient(135deg,#fa2d48,#a24bff);font-size:13px}
    .toast{position:fixed;left:50%;top:12px;transform:translate(-50%,-6px);padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;
      background:rgba(30,30,34,.7);backdrop-filter:blur(20px);border:.5px solid rgba(255,255,255,.2);opacity:0;transition:opacity .2s,transform .25s;z-index:6;white-space:nowrap}
    .toast.on{opacity:1;transform:translate(-50%,0)}`;

  let pip = null, timer = 0;
  const meta = () => { const d = Spicetify.Player.data; const it = d && (d.item || d.track); return (it && it.metadata) || {}; };
  const uriNow = () => { const d = Spicetify.Player.data; const it = d && (d.item || d.track); return it && it.uri; };
  const cover = (m) => { let u = m.image_xlarge_url || m.image_large_url || m.image_url || ""; if (u.startsWith("spotify:image:")) u = "https://i.scdn.co/image/" + u.slice(14); return u; };
  const mmss = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };

  async function open() {
    if (pip) { pip.close(); return; }
    try { pip = await documentPictureInPicture.requestWindow({ width: +localStorage.lgMiniW || 320, height: +localStorage.lgMiniH || 320 }); }
    catch (e) { pip = null; return; }
    const d = pip.document;
    d.title = "LiquidGlass";
    const st = d.createElement("style"); st.textContent = css; d.head.append(st);
    d.body.innerHTML =
      '<div class="bg"></div><div class="art"><img alt=""></div>' +
      '<div class="ov"><div class="title"></div><div class="artist"></div>' +
      '<div class="scrub"><span class="t1"></span><div class="bar"><i></i></div><span class="t2"></span></div>' +
      '<div class="ctl"><button class="pv" title="Previous">' + icons.prev + '</button>' +
      '<button class="pp" title="Play/Pause"></button>' +
      '<button class="nx" title="Next">' + icons.next + '</button>' +
      '<button class="ad" title="Add to playlist">' + icons.add + '</button></div></div>' +
      '<div class="drag" title="Drag to move"></div>' +
      '<button class="x" title="Close">' + icons.close + '</button>' +
      '<div class="menu"><div class="hd">Add to playlist</div><div class="ls"></div></div><div class="toast"></div>';
    const $ = (s) => d.querySelector(s);
    const B = d.body;

    // controls: visible while the mouse moves anywhere in the window, then 2.5 s more
    let hide = 0;
    const show = (ms) => { B.classList.add("show"); clearTimeout(hide); hide = setTimeout(() => { if (!$(".menu").classList.contains("open")) B.classList.remove("show"); }, ms); };
    d.addEventListener("mousemove", () => show(2500));
    d.addEventListener("mousedown", () => show(2500));
    d.documentElement.addEventListener("mouseleave", () => show(1200));

    // the drag area stops just above the controls, so the controls stay clickable
    const fit = () => { const o = $(".title"); if (o) B.style.setProperty("--ctl", (pip.innerHeight - o.getBoundingClientRect().top + 6) + "px"); };
    const save = () => { localStorage.lgMiniW = pip.innerWidth; localStorage.lgMiniH = pip.innerHeight; fit(); };
    setTimeout(fit, 50);
    pip.addEventListener("resize", save);

    $(".x").onclick = () => pip && pip.close();
    $(".pv").onclick = () => Spicetify.Player.back();
    $(".pp").onclick = () => { Spicetify.Player.togglePlay(); setTimeout(draw, 120); };
    $(".nx").onclick = () => Spicetify.Player.next();
    $(".bar").onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); Spicetify.Player.seek((e.clientX - r.left) / r.width); };

    // add to playlist
    let toastT = 0;
    const toast = (t) => { const el = $(".toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove("on"), 1600); };
    const menu = $(".menu");
    const closeMenu = () => { menu.classList.remove("open"); B.classList.remove("menu-open"); };
    $(".ad").onclick = async (e) => {
      e.stopPropagation();
      if (menu.classList.contains("open")) return closeMenu();
      const A = window.lgAddApi;
      if (!A) return;
      const ls = $(".ls");
      ls.innerHTML = '<div class="hd">Loading…</div>';
      menu.classList.add("open"); B.classList.add("menu-open");
      let list = [];
      try { list = await A.playlists(); } catch (err) {}
      ls.innerHTML = '<button class="row" data-liked="1"><span class="th lk">&#9829;</span><span>Liked Songs</span></button>' +
        list.map((p) => '<button class="row" data-uri="' + A.esc(p.uri) + '"><span class="th" style="background-image:url(&quot;' +
          A.esc(A.img(p.images && p.images[0] && p.images[0].url)) + '&quot;)"></span><span>' + A.esc(p.name) + "</span></button>").join("");
      ls.querySelectorAll(".row").forEach((r) => r.onclick = async () => {
        const name = r.textContent.replace("\u2665", "").trim(), uri = uriNow();
        closeMenu();
        if (!uri) return;
        try { if (r.dataset.liked) await A.like(uri); else await A.addTo(r.dataset.uri, uri); toast("Added to " + name); }
        catch (err) { toast("Couldn't add"); }
      });
    };
    d.addEventListener("mousedown", (e) => { if (!menu.contains(e.target) && !e.target.closest(".ad")) closeMenu(); });
    d.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

    let art = null, playing = null;
    function draw() {
      if (!pip) return;
      const m = meta(), u = cover(m);
      if (u !== art) { art = u; $(".art img").src = u; $(".bg").style.backgroundImage = u ? 'url("' + u + '")' : "none"; }
      $(".title").textContent = m.title || "";
      $(".artist").textContent = m.artist_name || "";
      const pos = Spicetify.Player.getProgress() || 0, dur = Spicetify.Player.getDuration() || 1;
      $(".bar i").style.transform = "scaleX(" + Math.min(pos / dur, 1) + ")";
      $(".t1").textContent = mmss(pos); $(".t2").textContent = "-" + mmss(dur - pos);
      const p = Spicetify.Player.isPlaying();
      if (p !== playing) { playing = p; $(".pp").innerHTML = p ? icons.pause : icons.play; B.classList.toggle("paused", !p); }
    }
    draw();
    show(2500);
    timer = setInterval(draw, 250);
    pip.addEventListener("pagehide", () => { clearInterval(timer); pip = null; });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest('[data-testid="pip-toggle-button"], [data-testid="desktop-pip-button"], .lg-popup-btn');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open();
  }, true);
})();

// Smooth exits. Spotify removes things instantly; we keep a detached copy of
// what was removed and fade it out on top:
// - the side panel (Now Playing / queue) when you hide it
// - the page you were on when Spicy Lyrics' full screen opened: shown again
//   while Spotify rebuilds that page after full screen, then cross-faded
(function lgExits() {
  const sideGone = [];
  let sideOpen = false, sideRect = null, mainRect = null, mainScroll = 0, lastPage = null, spicyStash = null;
  const keepRects = () => {
    const sb = document.querySelector(".Root__right-sidebar");
    const w = sb ? sb.offsetWidth : 0;
    if (w >= 200) { sideRect = sb.getBoundingClientRect(); sideOpen = true; }
    else if (w < 40) sideOpen = false;
    const mv = document.querySelector(".Root__main-view");
    if (mv) mainRect = mv.getBoundingClientRect();
  };
  setInterval(keepRects, 400);
  addEventListener("resize", keepRects);
  document.addEventListener("scroll", (e) => {
    const el = e.target;
    if (el instanceof Element && el.closest(".Root__main-view") && !el.closest("#SpicyLyricsPage")) mainScroll = el.scrollTop;
  }, true);

  function ghost(node, rect, cls, scroll) {
    const g = document.createElement("div");
    g.className = "lg-ghost " + cls;
    Object.assign(g.style, { left: rect.left + "px", top: rect.top + "px", width: rect.width + "px", height: rect.height + "px" });
    const inner = document.createElement("div");
    inner.className = "lg-ghost-inner";
    if (scroll) inner.style.transform = "translateY(" + -scroll + "px)";
    inner.append(node);
    g.append(inner);
    document.body.append(g);
    return g;
  }
  let ghostNow = null;
  function killGhost(soft) {
    const g = ghostNow; ghostNow = null;
    document.body.classList.remove("lg-return", "lg-has-ghost");
    if (g) { if (soft) fadeOut(g, 350); else g.remove(); }
  }
  document.addEventListener("fullscreenchange", () => killGhost());
  const fadeOut = (g, ms) => { g.classList.add("out"); setTimeout(() => g.remove(), ms + 50); };

  new MutationObserver((recs) => {
    let spicyAdded = false, spicyRemoved = false;
    for (const r of recs) {
      const t = r.target;
      r.removedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.id === "SpicyLyricsPage" || (n.querySelector && n.querySelector("#SpicyLyricsPage"))) { spicyRemoved = true; return; }
        // side panel content removed: candidate for a fade-out
        if (sideOpen && sideRect && t.closest && t.closest(".Root__right-sidebar") && n.querySelectorAll && n.querySelectorAll("*").length > 20) sideGone.push(n);
        // a whole page left the main view: remember it
        if (t.closest && t.closest(".Root__main-view") && n.querySelectorAll && n.querySelectorAll("*").length > 60 && !(n.closest && n.closest("#SpicyLyricsPage"))) {
          lastPage = { node: n, scroll: mainScroll, rect: mainRect, at: performance.now() };
        }
      });
      r.addedNodes.forEach((n) => {
        if (n.nodeType === 1 && (n.id === "SpicyLyricsPage" || (n.querySelector && n.querySelector("#SpicyLyricsPage")))) spicyAdded = true;
      });
    }
    if (sideGone.length) {
      const cands = sideGone.splice(0), rect = sideRect;
      requestAnimationFrame(() => {
        const sb = document.querySelector(".Root__right-sidebar");
        if (sb && sb.offsetWidth > 40) return; // just a re-render, panel still open
        if (!sideOpen) return; // already closed: Spotify updating hidden content
        sideOpen = false;
        const n = cands.sort((a, b) => b.querySelectorAll("*").length - a.querySelectorAll("*").length)[0];
        if (!n || n.isConnected) return;
        const g = ghost(n, rect, "lg-ghost-side");
        requestAnimationFrame(() => fadeOut(g, 260));
      });
    }
    if (spicyAdded && lastPage && performance.now() - lastPage.at < 1500) spicyStash = lastPage;
    if (spicyAdded && ghostNow) killGhost();
    if (spicyRemoved && spicyStash) {
      // Spicy re-mounts its page when switching to/from full screen: only treat
      // it as "closed" if it is still gone a moment later
      setTimeout(() => {
        if (!spicyStash || document.getElementById("SpicyLyricsPage") || document.fullscreenElement) return;
        const st = spicyStash; spicyStash = null;
        if (st.node.isConnected) return;
        const mv = document.querySelector(".Root__main-view");
        const rect = mv ? mv.getBoundingClientRect() : st.rect;
        if (!rect || rect.width < 200) return;
        const g = ghost(st.node, rect, "lg-ghost-main", st.scroll);
        ghostNow = g;
        document.body.classList.add("lg-return", "lg-has-ghost");
        const start = performance.now();
        (function wait() {
          if (ghostNow !== g) return;
          const page = document.querySelector(".Root__main-view .main-view-container__scroll-node-child");
          const imgs = page ? [...page.querySelectorAll("img")].filter((i) => i.complete && i.naturalWidth > 0).length : 0;
          if ((page && page.offsetHeight > innerHeight * 0.7 && imgs >= 3) || performance.now() - start > 2000) killGhost(true);
          else setTimeout(wait, 80);
        })();
      }, 120);
    }
  }).observe(document.body, { childList: true, subtree: true });
})();

// Player-bar buttons added by Spicy Lyrics have no stable class, only a
// tooltip. Read it: "Spicy Popup Lyrics" opens our mini player instead,
// the main Spicy Lyrics button is hidden.
(function lgPlaybarButtons() {
  const label = (b) => {
    const t = b._tippy && b._tippy.props && b._tippy.props.content;
    return (typeof t === "string" ? t : (t && t.textContent) || "") + " " + (b.getAttribute("aria-label") || "") + " " + (b.title || "");
  };
  function tag(b, text) {
    if (/spicy/i.test(text)) b.classList.add(/popup/i.test(text) ? "lg-popup-btn" : "lg-spicy-btn");
  }
  setInterval(() => {
    document.querySelectorAll(".Root__now-playing-bar button:not(.lg-popup-btn):not(.lg-spicy-btn)").forEach((b) => tag(b, label(b)));
  }, 1000);
  // fallback: read the tooltip that appears on hover
  document.addEventListener("mouseover", (e) => {
    const b = e.target.closest && e.target.closest(".Root__now-playing-bar button");
    if (!b || b.classList.contains("lg-popup-btn") || b.classList.contains("lg-spicy-btn")) return;
    setTimeout(() => {
      const tip = [...document.querySelectorAll(".tippy-box, [role=tooltip]")].map((t) => t.textContent).join(" ");
      tag(b, tip);
    }, 450);
  }, true);
})();

// Loading placeholders in song lists (the grey bars you see while scrolling
// fast) have no stable class. Find empty bars with a fill inside rows and tag
// them so user.css can turn them into faint glass.
(function lgPlaceholders() {
  const seen = new WeakSet();
  function scan() {
    document.querySelectorAll(".Root__main-view div:empty, .Root__main-view span:empty, .Root__right-sidebar div:empty").forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      const m = getComputedStyle(el).backgroundColor.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
      if (!m || (m[4] !== undefined && +m[4] < 0.05)) return;
      const r = +m[1], g = +m[2], b = +m[3];
      const greyish = Math.abs(r - g) < 14 && Math.abs(g - b) < 14 && r < 120;
      const faintWhite = r > 200 && g > 200 && b > 200 && m[4] !== undefined && +m[4] < 0.25;
      if (!greyish && !faintWhite) return;
      const h = el.getBoundingClientRect().height;
      if (h >= 6 && h <= 64) el.classList.add("lg-ph");
    });
  }
  let t = 0;
  document.addEventListener("scroll", () => { if (!t) t = setTimeout(() => { t = 0; scan(); }, 60); }, true);
  setInterval(scan, 1500);
})();

// Videos (Canvas in the side panel etc.) stay invisible until their first
// frame plays, then fade in, instead of flashing black.
document.addEventListener("playing", (e) => {
  if (e.target && e.target.tagName === "VIDEO") e.target.classList.add("lg-vready");
}, true);
// videos that already had a frame before the theme loaded
setInterval(() => document.querySelectorAll("video:not(.lg-vready)").forEach((v) => { if (v.readyState >= 2) v.classList.add("lg-vready"); }), 500);
