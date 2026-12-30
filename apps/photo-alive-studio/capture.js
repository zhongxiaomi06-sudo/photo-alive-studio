/* ============================================================
 * Photo Alive — capture: local smart enhance + real export
 *   MP4 : canvas.captureStream + MediaRecorder (optional soft
 *         synth music), recorded in real time over the loop
 *   GIF : offline per-frame render through the same engine, then
 *         PAGIF (median-cut + LZW) encoding on-device
 * ============================================================ */
(function () {
  "use strict";

  var App = window.App;
  var t = function (k, p) { return window.eazoI18n.t(k, p); };

  /* ================= local smart enhance ================= */
  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = reject;
      im.src = src;
    });
  }

  function enhanceBitmap(im) {
    var MAX = 1920;
    var s = Math.min(1, MAX / Math.max(im.naturalWidth, im.naturalHeight));
    var w = Math.max(2, Math.round(im.naturalWidth * s));
    var h = Math.max(2, Math.round(im.naturalHeight * s));
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    var img = g.getImageData(0, 0, w, h);
    var d = img.data;

    /* 1) per-channel percentile stretch (auto levels) */
    var hist = [new Float32Array(256), new Float32Array(256), new Float32Array(256)];
    var n = d.length / 4;
    for (var i = 0; i < d.length; i += 4) {
      hist[0][d[i]]++; hist[1][d[i + 1]]++; hist[2][d[i + 2]]++;
    }
    function pctl(ch, q) {
      var target = n * q, acc = 0;
      for (var v = 0; v < 256; v++) {
        acc += hist[ch][v];
        if (acc >= target) return v;
      }
      return 255;
    }
    var lo = [pctl(0, 0.012), pctl(1, 0.012), pctl(2, 0.012)];
    var hi = [pctl(0, 0.988), pctl(1, 0.988), pctl(2, 0.988)];
    var LUT = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
    for (var ch = 0; ch < 3; ch++) {
      var span = Math.max(8, hi[ch] - lo[ch]);
      var gain = 255 / span;
      for (var v = 0; v < 256; v++) {
        var x = (v - lo[ch]) * gain;
        LUT[ch][v] = x < 0 ? 0 : (x > 255 ? 255 : x);
      }
    }
    for (var j = 0; j < d.length; j += 4) {
      d[j] = LUT[0][d[j]];
      d[j + 1] = LUT[1][d[j + 1]];
      d[j + 2] = LUT[2][d[j + 2]];
    }

    /* 2) gentle unsharp mask (3x3, amount ~0.45) */
    var src = new Uint8ClampedArray(d);
    var amt = 0.45;
    for (var y = 1; y < h - 1; y++) {
      var row = y * w;
      for (var x = 1; x < w - 1; x++) {
        var o = (row + x) * 4;
        for (var c2 = 0; c2 < 3; c2++) {
          var blur = (src[o - 4 - w * 4 + c2] + src[o + c2 - w * 4] + src[o + 4 - w * 4 + c2] +
                      src[o - 4 + c2] + src[o + c2] + src[o + 4 + c2] +
                      src[o - 4 + w * 4 + c2] + src[o + c2 + w * 4] + src[o + 4 + w * 4 + c2]) / 9;
          var sharp = src[o + c2] + amt * (src[o + c2] - blur);
          d[o + c2] = sharp < 0 ? 0 : (sharp > 255 ? 255 : sharp);
        }
      }
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.92);
  }

  var enhance = {
    working: false,
    run: function () {
      if (this.working) return;
      if (App.state.enhanced) { App.toast(t("toastEnhanced")); return; }
      if (!App.state.src) return;
      var btn = App.el("aiBtn");
      btn.classList.add("working");
      btn.querySelector("span").textContent = t("aiWorking");
      this.working = true;
      var src = App.state.src;
      setTimeout(function () {
        loadImage(src).then(function (im) {
          var enhanced = enhanceBitmap(im);
          return loadImage(enhanced).then(function () {
            App.state.src = enhanced;
            App.state.enhanced = true;
            App.photoEl.src = enhanced;
            var btn2 = App.el("aiBtn");
            btn2.classList.remove("working");
            btn2.classList.add("done");
            btn2.querySelector("span").textContent = t("aiDone");
            document.querySelector(".restore-row").classList.add("on");
            App.toast(t("toastEnhanced"));
            App.poke();
          });
        }).catch(function () {
          var btn3 = App.el("aiBtn");
          btn3.classList.remove("working");
          btn3.querySelector("span").textContent = t("aiAction");
        }).then(function () { enhance.working = false; });
      }, 60);
    },
    restore: function () {
      if (App.state.enhanced && App.state.original) {
        App.photoEl.src = App.state.original;
        App.state.src = App.state.original;
        App.state.enhanced = false;
        App.hideRestore();
        var btn = App.el("aiBtn");
        btn.classList.remove("working", "done");
        btn.querySelector("span").textContent = t("aiAction");
        App.toast(t("toastRestored"));
      }
    }
  };
  window.AppEnhance = enhance;

  /* ================= export support checks ================= */
  var canvasEl = App.fxCanvas;
  function mediaSupported() {
    try {
      return !!(window.MediaRecorder && typeof canvasEl.captureStream === "function");
    } catch { return false; }
  }
  function pickMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return "";
  }

  /* ================= soft ambient music (synth, no assets) ================= */
  var audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }
  function buildPadBuffer(ctx, seconds) {
    var sr = ctx.sampleRate;
    var len = Math.max(1, Math.round(sr * seconds));
    var buf = ctx.createBuffer(1, len, sr);
    var data = buf.getChannelData(0);
    var chords = [
      [110.00, 164.81, 220.00, 261.63],   /* Am */
      [87.31, 130.81, 174.61, 220.00],    /* F  */
      [130.81, 196.00, 261.63, 329.63],   /* C  */
      [98.00, 146.83, 196.00, 246.94]     /* G  */
    ];
    var cdur = seconds / 4;
    for (var c = 0; c < 4; c++) {
      var c0 = c * cdur;
      var notes = chords[c];
      for (var k = 0; k < notes.length; k++) {
        var f = notes[k];
        for (var det = -1; det <= 1; det += 2) {
          var fdet = f * (1 + det * 0.0016);
          for (var s = 0; s < len; s++) {
            var tt = s / sr;
            if (tt < c0 || tt > c0 + cdur) continue;
            var local = tt - c0;
            var env = Math.min(1, local / 0.8) * Math.min(1, (cdur - local) / 1.1);
            data[s] += Math.sin(2 * Math.PI * fdet * tt) * 0.045 * env;
          }
        }
      }
    }
    /* smooth the loop seam */
    var fade = Math.round(sr * 0.18);
    for (var e = 0; e < fade; e++) {
      var ram = e / fade;
      data[e] *= ram;
      data[len - 1 - e] *= ram;
    }
    return buf;
  }

  /* ================= export UI ================= */
  var fmtMp4 = App.el("fmtMp4"), fmtGif = App.el("fmtGif");
  var musicSw = App.el("musicSw"), doExport = App.el("doExport");
  var prog = App.el("prog"), progBar = App.el("progBar");
  var doneRow = App.el("doneRow");
  var canVideo = mediaSupported();
  var mimeType = canVideo ? pickMime() : "";

  function setFmt(f) {
    App.state.fmt = f;
    fmtMp4.classList.toggle("sel", f === "mp4");
    fmtGif.classList.toggle("sel", f === "gif");
    App.el("musicRow").style.display = f === "mp4" ? "flex" : "none";
  }
  fmtMp4.addEventListener("click", function () {
    if (!canVideo) { App.toast(t("exportUnsupported")); setFmt("gif"); return; }
    setFmt("mp4");
  });
  fmtGif.addEventListener("click", function () { setFmt("gif"); });
  musicSw.addEventListener("click", function () {
    App.state.music = !App.state.music;
    musicSw.classList.toggle("on", App.state.music);
  });
  musicSw.classList.add("on");

  var lenBtns = App.el("lenSeg").querySelectorAll("button");
  for (var lb = 0; lb < lenBtns.length; lb++) {
    (function (b) {
      b.addEventListener("click", function () {
        App.state.len = parseInt(b.dataset.len, 10);
        for (var q = 0; q < lenBtns.length; q++) lenBtns[q].classList.toggle("sel", lenBtns[q] === b);
        App.updateRatioText();
      });
    })(lenBtns[lb]);
  }

  /* ================= export runtimes ================= */
  function progressUI(p) {
    progBar.style.width = p + "%";
  }
  function setBusy(busy) {
    App.state.busy = busy;
    doExport.disabled = busy;
    if (busy) doExport.textContent = t("exportState");
    else doExport.textContent = t("exportNow");
    prog.style.display = busy ? "block" : "none";
    if (!busy) { progBar.style.width = "0%"; }
  }
  function showDone() { doneRow.classList.add("on"); }

  function finishRecord(blob, fmt, extOverride) {
    var record = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      fmt: fmt,
      ext: extOverride || (fmt === "mp4" ? "mp4" : "gif"),
      mime: blob.type,
      len: App.state.len,
      fx: App.state.fx,
      music: fmt === "mp4" && App.state.music,
      createdAt: Date.now(),
      photo: App.state.src,
      thumb: "",
      file: blob,
      w: blobW, h: blobH
    };
    App.makeThumb(App.state.src, 180, function (th) {
      record.thumb = th || "";
      App.saveWork(record).then(function () {
        showDone();
        App.toast(t("toastSaved"));
        App.renderWorksAll?.();
      }, function (error) {
        App.toast(t(error?.name === "QuotaExceededError" ? "toastQuota" : "toastSaveFailed"));
        var link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = record.id + "." + record.ext;
        link.textContent = t("saveFallback");
        link.id = "saveFallback";
        doneRow.after(link);
      }).finally(function () { setBusy(false); });
    });
    window.PA.setPeriod(5);
  }

  var blobW = 0, blobH = 0;

  /* ---------- MP4 (realtime) ---------- */
  function recordVideo(len) {
    var W = Math.round(canvasEl.width / App.DPR), H = Math.round(canvasEl.height / App.DPR);
    blobW = W; blobH = H;
    window.PA.setPeriod(len);

    var stream = canvasEl.captureStream(30);
    var musicNodes = [];
    var stopped = false;
    if (App.state.music) {
      var ac = ensureAudio();
      if (ac) {
        var dest = ac.createMediaStreamDestination();
        var src = ac.createBufferSource();
        src.buffer = buildPadBuffer(ac, len);
        src.loop = true;
        var g = ac.createGain();
        g.gain.value = 0.9;
        src.connect(g); g.connect(dest);
        src.start();
        musicNodes = [src, g, dest];
        dest.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
      }
    }

    var rec = new MediaRecorder(stream, { mimeType: mimeType, videoBitsPerSecond: 8e6 });
    var chunks = [];
    rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = function () {
      if (stopped) return;
      stopped = true;
      clearInterval(progIv);
      musicNodes.forEach(function (n) { try { if (n.stop) n.stop(); } catch {} });
      stream.getTracks().forEach(function (tr) { tr.stop(); });
      var type = rec.mimeType || mimeType;
      var blob = new Blob(chunks, { type: type });
      if (type.indexOf("mp4") >= 0) {
        finishRecord(blob, "mp4", "mp4");
      } else {
        /* browser only encodes webm — keep honest filename */
        var webm = new Blob(chunks, { type: "video/webm" });
        finishRecord(webm, "mp4", "webm");
      }
    };

    var progIv = setInterval(function () {
      var el = performance.now() - recStart;
      progressUI(Math.min(100, (el / (len * 1000)) * 100));
    }, 120);
    var recStart = performance.now();

    var cancelPaint = null;
    if (App.reduced) {
      var c0 = performance.now();
      var tmp = function () {
        window.PA.paintAt((performance.now() - c0) / 1000, App.liveCtx, window.innerWidth, window.innerHeight);
        if (!stopped) cancelPaint = requestAnimationFrame(tmp);
      };
      cancelPaint = requestAnimationFrame(tmp);
    }

    try {
      rec.start();
      setTimeout(function () { if (rec.state !== "inactive") rec.stop(); }, len * 1000);
    } catch {
      stopped = true;
      clearInterval(progIv);
      stream.getTracks().forEach(function (tr) { tr.stop(); });
      window.PA.setPeriod(5);
      setBusy(false);
      App.toast(t("exportUnsupported"));
    }
    if (cancelPaint && !App.reduced) { /* nothing */ }
  }

  /* ---------- GIF (offline frames) ---------- */
  function renderGif(len) {
    var im = App.photoEl;
    var iw = im.naturalWidth || 1280, ih = im.naturalHeight || 800;
    var s = Math.min(1, 520 / Math.max(iw, ih));
    var w = Math.max(64, Math.round(iw * s)), h = Math.max(64, Math.round(ih * s));
    blobW = w; blobH = h;
    window.PA.setPeriod(len);

    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d");
    try { g.filter = "saturate(.7)"; } catch {}

    var fps = 12, total = len * fps, delay = Math.round(100 / fps);
    var frames = [];
    var fi = 0;
    var PA = window.PA;

    function step() {
      var chunk = Math.min(6, total - fi);
      var t0 = performance.now();
      for (var k = 0; k < chunk; k++) {
        PA.paintAt(fi / fps, g);
        frames.push(g.getImageData(0, 0, w, h));
        fi++;
      }
      progressUI(20 + (fi / total) * 60);
      if (fi < total) {
        setTimeout(step, Math.max(0, 24 - (performance.now() - t0)));
      } else {
        setTimeout(function () {
          progressUI(88);
          try {
            var blob = window.PAGIF.encode(frames, w, h, delay);
            frames = null;
            finishRecord(blob, "gif");
          } catch {
            frames = null;
            window.PA.setPeriod(5);
            setBusy(false);
            App.toast(t("exportUnsupported"));
          }
        }, 30);
      }
    }
    setTimeout(step, 60);
  }

  /* ---------- start ---------- */
  doExport.addEventListener("click", function () {
    if (App.state.busy) { App.toast(t("toastBusyExport")); return; }
    var fallback = App.el("saveFallback");
    if (fallback) {
      URL.revokeObjectURL(fallback.href);
      fallback.remove();
    }
    if (App.state.fmt === "mp4" && !canVideo) { App.toast(t("exportUnsupported")); setFmt("gif"); return; }
    doneRow.classList.remove("on");
    setBusy(true);
    var len = App.state.len;
    if (App.state.fmt === "mp4") recordVideo(len);
    else renderGif(len);
  });

  /* ---------- open ---------- */
  var exportSheet = App.el("exportSheet");
  window.AppExport = {
    open: function () {
      if (!canVideo && App.state.fmt === "mp4") setFmt("gif");
      musicSw.classList.toggle("on", App.state.music);
      App.el("musicRow").style.display = App.state.fmt === "mp4" ? "flex" : "none";
      fmtMp4.classList.toggle("sel", App.state.fmt === "mp4");
      fmtGif.classList.toggle("sel", App.state.fmt === "gif");
      for (var q = 0; q < lenBtns.length; q++) lenBtns[q].classList.toggle("sel", parseInt(lenBtns[q].dataset.len, 10) === App.state.len);
      App.updateRatioText();
      doneRow.classList.remove("on");
      setBusy(false);
      App.openSheet(exportSheet);
    }
  };
})();
