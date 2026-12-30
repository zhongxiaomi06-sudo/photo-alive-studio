/* ============================================================
 * Photo Alive — app shell: boot, screensaver loop, chrome,
 * chips, photo pick / recommend, local works library (IndexedDB)
 * ============================================================ */
(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var i18n = window.eazoI18n;
  var t = function (k, p) { return i18n.t(k, p); };

  var photoEl = $("photo");
  var fxCanvas = $("fx");
  var liveCtx = fxCanvas.getContext("2d");
  var DPR = Math.min(2, window.devicePixelRatio || 1);
  try { liveCtx.filter = "saturate(.92)"; } catch {}

  var reduced = window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- shared app state ---------- */
  var App = {
    el: $, photoEl: photoEl, fxCanvas: fxCanvas, liveCtx: liveCtx,
    DPR: DPR, reduced: reduced,
    state: {
      src: "",            /* currently displayed source */
      original: "",       /* pre-enhance source */
      enhanced: false,
      fx: "sunset",
      fmt: "mp4",
      len: 5,
      music: true,
      busy: false,
      recommended: false
    },
    clockStart: 0,
    raf: 0,
    ready: false
  };
  window.App = App;

  var fxNameKey = function (k) { return window.PA.fxNameKey(k); };

  /* ---------- resize / dpr ---------- */
  function resizeCanvas() {
    var w = window.innerWidth, h = window.innerHeight;
    fxCanvas.width = Math.round(w * DPR);
    fxCanvas.height = Math.round(h * DPR);
    fxCanvas.style.width = w + "px";
    fxCanvas.style.height = h + "px";
    liveCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resizeCanvas);

  /* ---------- live loop (pure time function) ---------- */
  function frame() {
    var sec = (performance.now() - App.clockStart) / 1000;
    window.PA.paintAt(sec, liveCtx, window.innerWidth, window.innerHeight);
    if (!reduced) App.raf = requestAnimationFrame(frame);
  }
  function startLoop() {
    App.clockStart = performance.now();
    window.PA.setPhoto(photoEl);
    if (reduced) { window.PA.paintAt(0.7, liveCtx, window.innerWidth, window.innerHeight); }
    else { frame(); }
  }

  /* ---------- toast ---------- */
  var toastTimer = 0;
  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 2400);
  }

  /* ---------- chrome poke / hide (screensaver) ---------- */
  var hideTimer = 0;
  function poke() {
    var ch = $("chrome");
    ch.classList.remove("hide");
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { ch.classList.add("hide"); }, 4200);
  }
  document.addEventListener("pointerdown", function (e) {
    if (e.target.closest(".sheet")) return;
    var ch = $("chrome");
    if (ch.classList.contains("hide")) { poke(); return; }
    clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { ch.classList.add("hide"); }, 4200);
  });

  /* ---------- sheets ---------- */
  var scrim = $("scrim");
  function openSheet(el) {
    scrim.classList.add("on");
    el.classList.add("on");
    poke();
  }
  function closeSheets() {
    scrim.classList.remove("on");
    $("exportSheet").classList.remove("on");
    $("worksSheet").classList.remove("on");
  }
  scrim.addEventListener("click", closeSheets);

  /* ---------- fx selection ---------- */
  var chips = document.querySelectorAll(".chip");
  function setFxUi(k, recommended) {
    App.state.fx = k;
    window.PA.setFx(k);
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle("sel", chips[i].dataset.fx === k);
    }
    $("recTag").classList.toggle("on", !!recommended);
    $("effName").textContent = t(fxNameKey(k));
  }
  for (var i = 0; i < chips.length; i++) {
    (function (el) {
      el.addEventListener("click", function () {
        App.state.recommended = false;
        setFxUi(el.dataset.fx, false);
        poke();
      });
    })(chips[i]);
  }

  /* ---------- display fit: demo photo shows whole + blur-fill ---------- */
  var SAMPLE_SRC = "./assets/sample.jpg";
  var blurCache = {};
  function makeBlur(im) {
    try {
      var nw = im.naturalWidth;
      if (!nw) return null;
      var S = 120;
      var c = document.createElement("canvas");
      c.width = c.height = S;
      var g = c.getContext("2d");
      g.drawImage(im, 0, 0, S, S);
      var b = document.createElement("canvas");
      b.width = b.height = S;
      var bg = b.getContext("2d");
      bg.filter = "blur(14px)";
      bg.drawImage(c, 0, 0, S, S);
      bg.filter = "none";
      bg.fillStyle = "rgba(255,252,244,0.10)";
      bg.fillRect(0, 0, S, S);
      return b;
    } catch { return null; }
  }
  function ensureBackdrop() {
    var src = App.state.original || App.state.src;
    if (blurCache[src]) { window.PA.setBackdrop(blurCache[src]); return; }
    if (photoEl.complete && photoEl.naturalWidth) {
      var syncB = makeBlur(photoEl);
      if (syncB) { blurCache[src] = syncB; window.PA.setBackdrop(syncB); return; }
    }
    var im = new Image();
    im.onload = function () {
      var b = makeBlur(im);
      if (b) { blurCache[src] = b; window.PA.setBackdrop(b); }
    };
    im.onerror = function () { window.PA.setBackdrop(null); };
    im.src = src;
  }
  function applyFitMode() {
    /* engine auto-picks contain vs cover by overcrop; always provide a
     * blurred backdrop so any letterbox bars blend with the photo. */
    App.state.fitMode = false;
    window.PA.setFit(false);
    ensureBackdrop();
  }
  photoEl.addEventListener("load", applyFitMode);

  /* ---------- auto recommend from palette ---------- */
  function recommendFrom(src, cb) {
    var im = new Image();
    im.onload = function () {
      try {
        var c = document.createElement("canvas");
        c.width = 24; c.height = 16;
        var g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(im, 0, 0, 24, 16);
        var d = g.getImageData(0, 0, 24, 16).data;
        var warmPix = 0, coolPix = 0, whitePix = 0, lum = 0, n = d.length / 4;
        for (var j = 0; j < d.length; j += 4) {
          var r = d[j], gg = d[j + 1], b = d[j + 2];
          if (r - b > 28) warmPix++;
          else if (b - r > 28) coolPix++;
          if (r > 190 && gg > 190 && b > 190) whitePix++;
          lum += (r * 3 + gg * 6 + b) / 10;
        }
        var warmFrac = warmPix / n, coolFrac = coolPix / n, whiteFrac = whitePix / n;
        lum /= n;
        var pick;
        if (warmFrac > 0.15) pick = "sunset";
        else if (lum < 46) pick = "stars";
        else if (whiteFrac > 0.3) pick = "snow";
        else if (coolFrac > 0.3) pick = "sea";
        else pick = "cloud";
        cb(pick);
      } catch { cb(null); }
    };
    im.onerror = function () { cb(null); };
    im.src = src;
  }

  function applyRecommended(k) {
    if (!k) return;
    App.state.recommended = true;
    setFxUi(k, true);
  }

  /* ---------- pick a photo ---------- */
  var file = $("file");
  function pick() { file.click(); }
  $("pickBtn").addEventListener("click", function () { pick(); poke(); });
  $("uploadBtn").addEventListener("click", function () { pick(); poke(); });

  file.addEventListener("change", function () {
    var f = file.files && file.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var src = r.result;
      setPhotoSource(src);
      $("intro").classList.add("gone");
      toast(t("toastUpload"));
      recommendFrom(src, applyRecommended);
    };
    r.readAsDataURL(f);
    file.value = "";
  });

  function setPhotoSource(src) {
    App.state.original = src;
    App.state.src = src;
    App.state.enhanced = false;
    hideRestore();
    resetAiPill();
    photoEl.src = src;
  }

  /* ---------- AI pill UI helpers (logic in capture.js) ---------- */
  var restoreRow = document.querySelector(".restore-row");
  function resetAiPill() {
    var btn = $("aiBtn");
    btn.classList.remove("working", "done");
    btn.querySelector("span").textContent = t("aiAction");
  }
  function hideRestore() {
    restoreRow.classList.remove("on");
  }
  App.hideRestore = hideRestore;

  $("aiBtn").addEventListener("click", function () {
    if (!window.AppEnhance) return;
    window.AppEnhance.run();
  });
  restoreRow.querySelector("button").addEventListener("click", function () {
    if (!window.AppEnhance) return;
    window.AppEnhance.restore();
  });

  /* ---------- IndexedDB works library ---------- */
  var DB_NAME = "photo-alive-works", DB_VER = 1, STORE = "works";
  var dbPromise = new Promise(function (resolve, reject) {
    var req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = function () {
      var db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });

  function idb(op) {
    return dbPromise.then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, op.mode);
        var reqStore = tx.objectStore(STORE);
        var rq = reqStore[op.type].apply(reqStore, op.args || []);
        tx.oncomplete = function () { resolve(rq.result); };
        tx.onabort = function () { reject(tx.error || new DOMException("Transaction aborted", "AbortError")); };
        rq.onerror = function () { reject(rq.error); };
      });
    });
  }

  function saveWork(record) {
    return idb({ mode: "readwrite", type: "put", args: [record] });
  }
  function allWorks() {
    return idb({ mode: "readonly", type: "getAll" }).then(function (rows) {
      rows.sort(function (a, b) { return b.createdAt - a.createdAt; });
      return rows;
    });
  }
  function deleteWork(id) {
    return idb({ mode: "readwrite", type: "delete", args: [id] });
  }
  App.saveWork = saveWork;

  /* thumbnails */
  function makeThumb(src, size, cb) {
    var im = new Image();
    im.onload = function () {
      try {
        var c = document.createElement("canvas");
        var s = Math.min(1, size / Math.max(im.naturalWidth, im.naturalHeight));
        c.width = Math.max(1, Math.round(im.naturalWidth * s));
        c.height = Math.max(1, Math.round(im.naturalHeight * s));
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        cb(c.toDataURL("image/jpeg", 0.7));
      } catch { cb(""); }
    };
    im.onerror = function () { cb(""); };
    im.src = src;
  }
  App.makeThumb = makeThumb;

  /* ---------- works UI ---------- */
  var worksList = $("worksList");
  function fmtTag(w) {
    return w.fmt === "mp4" ? "MP4" : "GIF";
  }
  function renderWorks(rows) {
    worksList.innerHTML = "";
    $("worksEmpty").style.display = rows.length ? "none" : "block";
    rows.forEach(function (w) {
      var row = document.createElement("div");
      row.className = "wrow";

      var img = document.createElement("img");
      img.className = "th";
      img.alt = "";
      img.src = w.thumb || w.photo;

      var info = document.createElement("div");
      info.className = "wi";
      var nm = document.createElement("div");
      nm.className = "wn";
      var tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = fmtTag(w);
      nm.appendChild(tag);
      nm.appendChild(document.createTextNode(t(fxNameKey(w.fx))));
      var d = document.createElement("div");
      d.className = "wd";
      var len = w.len || 5;
      d.textContent = new Date(w.createdAt).toLocaleString(i18n.getLocale() === "en-US" ? "en-US" : "zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) + "  ·  " + len + "s";
      info.appendChild(nm);
      info.appendChild(d);

      var acts = document.createElement("div");
      acts.className = "act";
      var mk = function (key, cls, fn) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = t(key);
        if (cls) b.className = cls;
        b.addEventListener("click", fn);
        acts.appendChild(b);
      };
      mk("actReplay", "", function () {
        replayWork(w);
      });
      mk("actDownload", "", function () {
        downloadWork(w);
      });
      mk("actDelete", "danger", function () {
        deleteWork(w.id).then(function () { renderWorksAll(); });
      });

      row.appendChild(img);
      row.appendChild(info);
      row.appendChild(acts);
      worksList.appendChild(row);
    });
  }

  function renderWorksAll() {
    allWorks().then(renderWorks).catch(function () { renderWorks([]); });
  }

  function replayWork(w) {
    App.state.original = w.photo;
    App.state.src = w.photo;
    App.state.enhanced = false;
    App.state.recommended = false;
    photoEl.src = w.photo;
    $("intro").classList.add("gone");
    setFxUi(w.fx, false);
    hideRestore();
    resetAiPill();
    closeSheets();
    poke();
  }

  function downloadWork(w) {
    if (!w.file) return;
    var url = URL.createObjectURL(w.file);
    var a = document.createElement("a");
    a.href = url;
    a.download = "photo-alive-" + w.id + "." + (w.ext || (w.fmt === "mp4" ? "mp4" : "gif"));
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }
  App.downloadWork = downloadWork;

  $("worksBtn").addEventListener("click", function () {
    renderWorksAll();
    openSheet($("worksSheet"));
  });
  $("viewWorksBtn").addEventListener("click", function () {
    closeSheets();
    renderWorksAll();
    openSheet($("worksSheet"));
  });

  /* ---------- locale-aware dynamic bits ---------- */
  function refreshLocaleText() {
    $("effName").textContent = t(fxNameKey(App.state.fx));
    updateRatioText();
    var btn = $("aiBtn");
    if (!btn.classList.contains("working") && !btn.classList.contains("done")) {
      btn.querySelector("span").textContent = t("aiAction");
    }
    if (btn.classList.contains("done")) btn.querySelector("span").textContent = t("aiDone");
  }
  window.addEventListener("eazo:localechange", function () {
    refreshLocaleText();
    if ($("worksSheet").classList.contains("on")) renderWorksAll();
  });

  /* ---------- export sheet wiring (capture.js runs the work) ---------- */
  var exportSheet = $("exportSheet");
  $("exportBtn").addEventListener("click", function () {
    if (window.AppExport) window.AppExport.open();
    else openSheet(exportSheet);
  });

  function updateRatioText() {
    $("ratioVal").textContent = t("aspectValue", { n: App.state.len });
  }
  App.updateRatioText = updateRatioText;

  /* expose bits used by capture.js */
  App.poke = poke;
  App.toast = toast;
  App.setFxUi = setFxUi;
  App.closeSheets = closeSheets;
  App.openSheet = openSheet;
  App.renderWorksAll = renderWorksAll;
  App.setPhotoSource = setPhotoSource;

  /* ---------- boot ---------- */
  i18n.ready.then(function () {
    resizeCanvas();
    window.PA.setReduced(reduced);
    startLoop();
    refreshLocaleText();

    /* first-paint demo photo + suggestion */
    var recommended = false;
    function doRecommend() {
      if (recommended) return;
      recommended = true;
      recommendFrom(photoEl.src, applyRecommended);
    }
    if (photoEl.complete && photoEl.naturalWidth) {
      App.state.src = SAMPLE_SRC;
      App.state.original = SAMPLE_SRC;
      applyFitMode();
      doRecommend();
    } else {
      photoEl.onload = function () {
        App.state.src = SAMPLE_SRC;
        App.state.original = SAMPLE_SRC;
        applyFitMode();
        doRecommend();
      };
    }

    /* first hint fades after a while */
    setTimeout(function () {
      var hf = $("hintFirst");
      hf.style.opacity = "0";
      setTimeout(function () { hf.style.display = "none"; }, 1200);
    }, 6000);

    App.ready = true;
  });
})();
