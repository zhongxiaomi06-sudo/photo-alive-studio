/* ============================================================
 * PA — Photo Alive rendering engine
 * Pure time-function renderer: given a target canvas ctx and a
 * time t it paints the whole living scene. Rendering never
 * mutates state, so live playback and offline GIF capture give
 * identical frames. Every motion uses integer "wrap counts" per
 * loop period P => exports are truly seamless loops.
 * ============================================================ */
(function (global) {
  "use strict";

  var TAU = Math.PI * 2;
  var rand = function (a, b) { return a + Math.random() * (b - a); };

  /* ---- effect world: fx -> particle kind, rays, tint (muted) ---- */
  var FX = {
    sunset: { name: "fxNameSunset", p: "ember",  rays: true,  tint: [255, 150, 80, 0.05] },
    cloud:  { name: "fxNameCloud",  p: "mist",   rays: false, tint: [200, 214, 240, 0.05] },
    sea:    { name: "fxNameSea",    p: "glint",  rays: false, tint: [120, 180, 255, 0.05] },
    stars:  { name: "fxNameStars",  p: "stars",  rays: false, tint: [60, 80, 160, 0.07] },
    water:  { name: "fxNameWater",  p: "rain",   rays: false, tint: [150, 230, 210, 0.05] },
    city:   { name: "fxNameCity",   p: "bokeh",  rays: false, tint: [200, 140, 255, 0.05] },
    snow:   { name: "fxNameSnow",   p: "snow",   rays: false, tint: [230, 240, 255, 0.04] },
    forest: { name: "fxNameForest", p: "dapple", rays: false, tint: [180, 220, 120, 0.05] }
  };

  var COUNT = { ember: 44, mist: 6, glint: 26, stars: 92, rain: 56, bokeh: 28, snow: 66, dapple: 9 };

  /* Behaviour table.
   * vx / vy = wrap counts per loop period (integers => seamless);
   * oscM range = harmonic used for sway / twinkle;
   * wrapX/wrapY = which axis wraps over the period. */
  var KIND = {
    ember:  { col: ["255,178,122", "255,150,172"], size: [0.005, 0.014], swayA: [0.008, 0.022], oscM: [1, 1], tw: 0,
              wrapY: true,  vy: [-2, -1], wrapX: false, vx: [0, 0], alpha: [0.3, 0.8] },
    mist:   { col: ["207,220,240"],                size: [0.28, 0.6],   swayA: 0,             oscM: 0,    tw: 0,
              wrapY: false, vy: [0, 0], wrapX: true,  vx: [-1, 1], alpha: [0.04, 0.07] },
    glint:  { col: ["255,241,206", "236,226,255"], size: [0.03, 0.085], swayA: 0,             oscM: 0,    tw: 1,
              wrapY: false, vy: [0, 0], wrapX: true,  vx: [-1, 1], alpha: [0.22, 0.55] },
    stars:  { col: ["255,255,255", "255,244,214"], size: [0.0022, 0.005], swayA: 0,           oscM: 0,    tw: 1,
              wrapY: false, vy: [0, 0], wrapX: false, vx: [0, 0], alpha: [0.35, 0.9] },
    rain:   { col: ["202,240,226", "228,246,236"], size: [0.0016, 0.0032], swayA: 0,          oscM: 0,    tw: 0,
              wrapY: true,  vy: [2, 4], wrapX: true,  vx: [-1, -1], alpha: [0.18, 0.5] },
    bokeh:  { col: ["255,216,172", "255,188,214"], size: [0.02, 0.075], swayA: [0.008, 0.024], oscM: [1, 1], tw: 1,
              wrapY: true,  vy: [-2, -1], wrapX: false, vx: [0, 0], alpha: [0.15, 0.42] },
    snow:   { col: ["255,255,255"],                size: [0.0022, 0.005], swayA: [0.006, 0.02], oscM: [1, 2], tw: 0,
              wrapY: true,  vy: [1, 2], wrapX: false, vx: [0, 0], alpha: [0.4, 0.9] },
    dapple: { col: ["236,216,160"],                size: [0.07, 0.2],   swayA: 0,             oscM: 0,    tw: 1,
              wrapY: false, vy: [0, 0], wrapX: true,  vx: [-1, 1], alpha: [0.035, 0.06] }
  };

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function countFrom(range) {          /* integer in [a,b], never 0 */
    var lo = Math.ceil(range[0]), hi = Math.floor(range[1]);
    var list = [];
    for (var k = lo; k <= hi; k++) if (k !== 0) list.push(k);
    return list.length ? pick(list) : 0;
  }
  function pickOrCount(rangeOrList) {
    if (rangeOrList.length > 2) return pick(rangeOrList);
    return countFrom(rangeOrList);
  }

  function makeParticle(kind) {
    var kb = KIND[kind];
    return {
      kind: kind,
      col: pick(kb.col),
      a: rand(kb.alpha[0], kb.alpha[1]),
      size: rand(kb.size[0], kb.size[1]),
      ph: Math.random(),
      x0: Math.random(), y0: Math.random(),
      oscM: Array.isArray(kb.oscM) ? rand(kb.oscM[0], kb.oscM[1]) : 0,
      swayA: Array.isArray(kb.swayA) ? rand(kb.swayA[0], kb.swayA[1]) : 0,
      kx: kb.wrapX ? pickOrCount(kb.vx) : 0,
      ky: kb.wrapY ? pickOrCount(kb.vy) : 0
    };
  }

  /* ---- engine state ---- */
  var photo = null;
  var backdrop = null;    /* blurred fill canvas used in fit mode */
  var fit = false;        /* true = whole photo visible + blur-fill bars */
  var curFx = "sunset";
  var P = 5;              /* loop period (seconds) — seamless over P */
  var reduced = false;
  var particles = [];

  function rebuild() {
    particles = [];
    if (reduced) return;
    var n = COUNT[FX[curFx].p];
    for (var i = 0; i < n; i++) particles.push(makeParticle(FX[curFx].p));
  }

  function wrap01(v) { v -= Math.floor(v); return v < 0 ? v + 1 : v; }

  function drawPhoto(ctx, W, H, t) {
    if (!photo || !photo.naturalWidth) return;
    var iw = photo.naturalWidth, ih = photo.naturalHeight;

    /* cover ratio vs contain ratio: if cover would crop away more than
     * ~14% of either dimension, fall back to showing the whole photo
     * (contain) with a soft fill behind — prevents the "half image" look
     * on viewports whose aspect differs from the photo. */
    var coverS = Math.max(W / iw, H / ih);
    var containS = Math.min(W / iw, H / ih);
    var cropX = 1 - (W / (iw * coverS));
    var cropY = 1 - (H / (ih * coverS));
    var overcrop = Math.max(cropX, cropY);

    var useContain = fit || overcrop > 0.14;

    if (useContain) {
      /* whole photo visible; blurred fill (or warm paper) behind the bars */
      var bd = backdrop && (backdrop.naturalWidth || backdrop.width);
      if (bd) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(backdrop, 0, 0, W, H);
      } else {
        ctx.fillStyle = "#EDE4D3";
        ctx.fillRect(0, 0, W, H);
      }
      var z = 1 + 0.012 * (0.5 + 0.5 * Math.sin(TAU * (1 * (t / P) + 0.1)));
      var dW = iw * containS * z, dH = ih * containS * z;
      ctx.drawImage(photo, (W - dW) / 2, (H - dH) / 2, dW, dH);
      return;
    }

    var z = 1.045 + 0.012 * Math.sin(TAU * (1 * (t / P) + 0.15));
    var scale = coverS * z;
    var dW = iw * scale, dH = ih * scale;
    var m = Math.min(W, H);
    var dx = 0.006 * m * Math.sin(TAU * (1 * (t / P) + 0.7));
    var dy = 0.004 * m * Math.cos(TAU * (1 * (t / P) + 0.3));
    ctx.drawImage(photo, (W - dW) / 2 + dx, (H - dH) / 2 + dy, dW, dH);
  }

  function drawRays(ctx, W, H, t) {
    ctx.save();
    ctx.translate(W * 0.42, H * 0.10);
    ctx.rotate(Math.sin(TAU * (0.5 * (t / P) + 0.1)) * 0.1 + 0.02 * Math.sin(TAU * (1 * (t / P))));
    ctx.globalCompositeOperation = "lighter";
    for (var i = 0; i < 5; i++) {
      var a0 = -1.15 + i * 0.5;
      var x2 = Math.cos(a0) * W * 1.3, y2 = Math.sin(a0) * W * 1.3;
      var x3 = Math.cos(a0 + 0.22) * W * 1.3, y3 = Math.sin(a0 + 0.22) * W * 1.3;
      var al = 0.1 * (0.7 + 0.3 * Math.sin(TAU * (1 * (t / P) + i * 0.23)));
      var g = ctx.createLinearGradient(0, 0, x2, y2);
      g.addColorStop(0, "rgba(255,196,120," + al.toFixed(3) + ")");
      g.addColorStop(1, "rgba(255,196,120,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawParticle(ctx, W, H, t, p) {
    var m = Math.min(W, H);
    var tt = t / P;
    var ph = p.ph;

    var pad = m * 0.3, spanW = W + pad * 2, spanH = H + pad * 2;

    /* wrapped axes: integer counts guarantee seamless loop */
    var fx0 = p.wrapX ? wrap01(p.x0 + p.kx * tt) : p.x0;
    var fy0 = p.wrapY ? wrap01(p.y0 + p.ky * tt) : p.y0;
    var x = fx0 * spanW - pad;
    var y = fy0 * spanH - pad;

    /* sway (oscillatory, periodic by integer harmonic) */
    var oscA = p.swayA * m;
    if (oscA > 0) {
      var wav = Math.sin(TAU * (p.oscM * tt + ph));
      if (p.wrapY) x += wav * oscA;          /* fall / rise with drift */
      else y += wav * oscA;
    }

    var size = Math.max(0.6, p.size * m);
    if (x < -size * 2 || x > W + size * 2 || y < -size * 2 || y > H + size * 2) return;

    var kind = p.kind;
    var tw = KIND[kind].tw;
    var aMul = tw ? (0.55 + 0.45 * Math.sin(TAU * (2 * tt + ph))) : 1;
    var alpha = p.a * aMul;

    if (kind === "glint") {
      var grd = ctx.createLinearGradient(x, y, x + size * 3, y);
      grd.addColorStop(0, "rgba(" + p.col + ",0)");
      grd.addColorStop(0.5, "rgba(" + p.col + "," + Math.min(1, alpha).toFixed(3) + ")");
      grd.addColorStop(1, "rgba(" + p.col + ",0)");
      ctx.fillStyle = grd;
      ctx.fillRect(x, y - 0.8, size * 3, 1.6);
    } else if (kind === "stars") {
      alpha = p.a * (0.25 + 0.75 * Math.abs(Math.sin(TAU * (2 * tt + ph))));
      ctx.fillStyle = "rgba(" + p.col + "," + alpha.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
    } else if (kind === "mist" || kind === "dapple") {
      ctx.fillStyle = "rgba(" + p.col + "," + alpha.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
    } else if (kind === "rain") {
      ctx.strokeStyle = "rgba(" + p.col + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = Math.max(1, size);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - size * 7, y + size * 10);
      ctx.stroke();
    } else if (kind === "snow") {
      ctx.fillStyle = "rgba(" + p.col + "," + alpha.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
    } else { /* ember / bokeh soft circle; bokeh gets a hot core */
      ctx.fillStyle = "rgba(" + p.col + "," + Math.min(1, alpha).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
      if (kind === "bokeh") {
        ctx.fillStyle = "rgba(255,255,255," + (0.2 * aMul).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(x - size * 0.3, y - size * 0.3, size * 0.38, 0, TAU); ctx.fill();
      }
    }
  }

  /* paint the whole scene onto ctx (any size) at time t.
   * Optional w/h give the LOGICAL drawing size — pass these when the ctx
   * has a DPR transform applied (live playback). When omitted we fall back
   * to the backing-store pixel size (offline capture, no transform). */
  function paintAt(t, ctx, w, h) {
    var W = w || ctx.canvas.width, H = h || ctx.canvas.height;
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    var cfg = FX[curFx];
    drawPhoto(ctx, W, H, t);
    if (cfg.rays) drawRays(ctx, W, H, t);
    if (cfg.tint) {
      ctx.fillStyle = "rgba(" + cfg.tint[0] + "," + cfg.tint[1] + "," + cfg.tint[2] + "," + cfg.tint[3] + ")";
      ctx.fillRect(0, 0, W, H);
    }
    for (var i = 0; i < particles.length; i++) drawParticle(ctx, W, H, t, particles[i]);
  }

  global.PA = {
    FX_ORDER: Object.keys(FX),
    paintAt: paintAt,
    setPhoto: function (img) { photo = img; },
    setFit: function (b) { fit = !!b; },
    setBackdrop: function (el) { backdrop = el || null; },
    setFx: function (k) { if (FX[k]) { curFx = k; rebuild(); } return curFx; },
    getFx: function () { return curFx; },
    fxNameKey: function (k) { return (FX[k] || FX.sunset).name; },
    setPeriod: function (s) { P = Math.max(1, s); },
    getPeriod: function () { return P; },
    setReduced: function (b) { reduced = !!b; rebuild(); },
    rebuild: rebuild
  };
})(window);
