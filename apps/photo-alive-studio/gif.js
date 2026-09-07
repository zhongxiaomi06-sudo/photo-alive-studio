/* ============================================================
 * PAGIF — dependency-free GIF89a encoder
 * Median-cut local palettes + LZW. encode() accepts an array of
 * ImageData-like {data,width,height} all of the same size.
 * ============================================================ */
(function (global) {
  "use strict";

  function ByteWriter() {
    this.bytes = [];
  }
  ByteWriter.prototype.u8 = function (v) { this.bytes.push(v & 255); };
  ByteWriter.prototype.u16 = function (v) {
    this.bytes.push(v & 255, (v >> 8) & 255);
  };
  ByteWriter.prototype.str = function (s) {
    for (var i = 0; i < s.length; i++) this.bytes.push(s.charCodeAt(i) & 255);
  };
  ByteWriter.prototype.subBlock = function (data) {
    for (var i = 0; i < data.length; i += 255) {
      var n = Math.min(255, data.length - i);
      this.u8(n);
      for (var j = 0; j < n; j++) this.bytes.push(data[i + j]);
    }
    this.u8(0);
  };

  /* ---------- histogram + median cut ---------- */
  function histogram(pix) {
    var map = new Map();
    for (var i = 0; i < pix.length; i += 4) {
      var r = pix[i], g = pix[i + 1], b = pix[i + 2];
      var key = (r << 16) | (g << 8) | b;
      map.set(key, (map.get(key) || 0) + 1);
    }
    var out = [];
    map.forEach(function (count, key) {
      out.push([(key >> 16) & 255, (key >> 8) & 255, key & 255, count]);
    });
    return out;
  }

  function medianCut(colors, maxColors) {
    if (colors.length === 0) return [[[0, 0, 0, 1]]];
    var buckets = [colors];
    while (buckets.length < maxColors) {
      var bi = -1, bestRange = -1;
      for (var b = 0; b < buckets.length; b++) {
        var rng = colorRange(buckets[b]);
        if (rng.range > bestRange) { bestRange = rng.range; bi = b; }
      }
      if (bi < 0 || buckets[bi].length < 2) break;
      var bucket = buckets[bi];
      var axis = bestAxis(bucket);
      bucket.sort(function (a, b2) { return a[axis] - b2[axis]; });
      var total = 0;
      for (var k = 0; k < bucket.length; k++) total += bucket[k][3];
      var half = 0, split = 0;
      for (; split < bucket.length; split++) {
        half += bucket[split][3];
        if (half >= total / 2) break;
      }
      split = Math.max(1, Math.min(bucket.length - 1, split + 1));
      buckets.splice(bi, 1, bucket.slice(0, split), bucket.slice(split));
    }
    return buckets.map(function (b) {
      var r = 0, g = 0, bl = 0, n = 0;
      for (var i = 0; i < b.length; i++) { r += b[i][0] * b[i][3]; g += b[i][1] * b[i][3]; bl += b[i][2] * b[i][3]; n += b[i][3]; }
      return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
    });
  }

  function colorRange(bucket) {
    var minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (var i = 0; i < bucket.length; i++) {
      var c = bucket[i];
      if (c[0] < minR) minR = c[0]; if (c[0] > maxR) maxR = c[0];
      if (c[1] < minG) minG = c[1]; if (c[1] > maxG) maxG = c[1];
      if (c[2] < minB) minB = c[2]; if (c[2] > maxB) maxB = c[2];
    }
    return { range: Math.max(maxR - minR, maxG - minG, maxB - minB) };
  }
  function bestAxis(bucket) {
    var minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (var i = 0; i < bucket.length; i++) {
      var c = bucket[i];
      if (c[0] < minR) minR = c[0]; if (c[0] > maxR) maxR = c[0];
      if (c[1] < minG) minG = c[1]; if (c[1] > maxG) maxG = c[1];
      if (c[2] < minB) minB = c[2]; if (c[2] > maxB) maxB = c[2];
    }
    var r = maxR - minR, g = maxG - minG, b = maxB - minB;
    return r >= g && r >= b ? 0 : (g >= b ? 1 : 2);
  }

  function indexFrame(pix, palette) {
    /* cube-lookup cache: 5-5-5 space -> nearest palette entry */
    var cache = new Int16Array(32768).fill(-1);
    var idx = new Uint8Array(pix.length / 4);
    var palR = [], palG = [], palB = [];
    for (var p = 0; p < palette.length; p++) { palR.push(palette[p][0]); palG.push(palette[p][1]); palB.push(palette[p][2]); }
    for (var i = 0, o = 0; i < pix.length; i += 4, o++) {
      var r = pix[i], g = pix[i + 1], b = pix[i + 2];
      var ck = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      var best = cache[ck];
      if (best < 0) {
        best = 0;
        var dMin = Infinity;
        for (var q = 0; q < palette.length; q++) {
          var dr = r - palR[q], dg = g - palG[q], db = b - palB[q];
          var d = dr * dr + dg * dg + db * db;
          if (d < dMin) { dMin = d; best = q; }
        }
        cache[ck] = best;
      }
      idx[o] = best;
    }
    return idx;
  }

  /* ---------- LZW ---------- */
  function lzwEncode(indexed, minCodeSize) {
    var clear = 1 << minCodeSize, eoi = clear + 1;
    var out = [];
    var codeSize = minCodeSize + 1;
    var dict = new Map();
    var next = eoi + 1;
    var acc = 0, nbits = 0;

    function emit(code) {
      acc |= code << nbits;
      nbits += codeSize;
      while (nbits >= 8) {
        out.push(acc & 255);
        acc >>>= 8;
        nbits -= 8;
      }
    }

    emit(clear);
    var prefix = indexed[0];
    for (var i = 1; i < indexed.length; i++) {
      var ch = indexed[i];
      var key = prefix + "," + ch;
      var found = dict.get(key);
      if (found !== undefined) {
        prefix = found;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next);
        next++;
        if (next > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clear);
        codeSize = minCodeSize + 1;
        dict.clear();
        next = eoi + 1;
      }
      prefix = ch;
    }
    emit(prefix);
    emit(eoi);
    if (nbits > 0) out.push(acc & 255);
    return out;
  }

  /* ---------- public encode ---------- */
  /* frames: [{data,width,height}]  (RGBA, same w/h) */
  function encode(frames, w, h, delayCs) {
    var MAX_COLORS = 192;
    var w2 = new ByteWriter();
    w2.str("GIF89a");
    w2.u16(w); w2.u16(h);
    w2.u8(0x00);           /* no global color table */
    w2.u8(0); w2.u8(0);

    /* loop forever */
    w2.u8(0x21); w2.u8(0xFF); w2.u8(0x0B);
    w2.str("NETSCAPE2.0");
    w2.u8(3); w2.u8(1); w2.u16(0); w2.u8(0);

    for (var f = 0; f < frames.length; f++) {
      var pix = frames[f].data;
      var colors = histogram(pix);
      var palette = medianCut(colors, Math.min(MAX_COLORS, Math.max(8, colors.length)));
      var indexed = indexFrame(pix, palette);
      var minCodeSize = 8;

      /* graphic control */
      w2.u8(0x21); w2.u8(0xF9); w2.u8(0x04);
      w2.u8(0x04);             /* disposal: restore to background */
      w2.u16(delayCs); w2.u8(0); w2.u8(0);

      /* image descriptor + local palette */
      w2.u8(0x2C);
      w2.u16(0); w2.u16(0); w2.u16(w); w2.u16(h);
      w2.u8(0x80 | (minCodeSize - 1));   /* local color table, 256 entries */
      for (var p = 0; p < palette.length; p++) {
        w2.u8(palette[p][0]); w2.u8(palette[p][1]); w2.u8(palette[p][2]);
      }
      for (var pad = palette.length; pad < 256; pad++) { w2.u8(0); w2.u8(0); w2.u8(0); }

      /* LZW image data */
      w2.u8(minCodeSize);
      w2.subBlock(lzwEncode(indexed, minCodeSize));
    }

    w2.u8(0x3B);
    return new Blob([new Uint8Array(w2.bytes)], { type: "image/gif" });
  }

  global.PAGIF = { encode: encode };
})(window);
