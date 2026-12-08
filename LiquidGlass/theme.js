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
