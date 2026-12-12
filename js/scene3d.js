/**
 * The hero figure: an interactive 3D pressure vessel, drawn on a 2D canvas with
 * a hand-written projection. No WebGL, no library, no build step.
 *
 * Why a vessel: it is the object a process engineer already pictures, and it is
 * the one thing on this page that is a shape rather than a number. Why canvas
 * and not three.js: the whole site is dependency-free and opens offline.
 *
 * How the shell is drawn. The body is a surface of revolution, so at any height
 * the visible surface is one arc from the left silhouette to the right. That arc
 * is projected, given a gradient whose colour stops come from the analytic
 * normal at each sample, and filled. Filling arcs rather than quads is what
 * makes the body read as one turned surface: quad fills at this size quantise
 * into visible stripes, and a mesh of stripes reads as an unfinished export.
 * Depth is still real: a second, vertical gradient multiplies over the whole
 * silhouette so the caps fall away from the light.
 *
 * Interaction: drag to orbit, arrow keys when focused, and the flow entered in
 * the calculators drives the stream through the inlet. Respects
 * prefers-reduced-motion by rendering one static frame.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('vessel');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ state */
  let yaw = -0.62;
  let pitch = 0.15;
  let dragging = false;
  let lastX = 0, lastY = 0;
  let flow = 1;
  let t = 0;

  /* --------------------------------------------------------------- the body
   * A real vessel section, not a blob: a straight cylindrical shell with
   * 2:1 elliptical heads at each end. r(y) is the outer profile, and its
   * derivative is what the surface normal needs.
   *
   *   y in [-HALF, HALF], shell for |y| <= SHELL, head beyond it.
   */
  const HALF = 1.55;        // half the overall height
  const SHELL = 0.86;       // half the straight length
  const HEAD = HALF - SHELL;

  function radiusAt(y) {
    const a = Math.abs(y);
    if (a <= SHELL) return 1;
    const u = Math.min((a - SHELL) / HEAD, 0.9995);
    return Math.sqrt(1 - u * u);
  }
  function dRadiusAt(y) {    // dr/dy, signed
    const a = Math.abs(y);
    const sgn = y >= 0 ? 1 : -1;
    if (a <= SHELL) return 0;
    const u = Math.min((a - SHELL) / HEAD, 0.9995);
    return sgn * (-u / (HEAD * Math.sqrt(1 - u * u)));
  }

  function profile(v) {
    const y = -HALF + 2 * HALF * v;
    return { y, r: radiusAt(y), drdy: dRadiusAt(y) };
  }

  // Outward normal at (theta, v) on the body, already normalised.
  function bodyNormal(theta, p) {
    const n = [Math.cos(theta), -p.drdy, Math.sin(theta)];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }

  function bodyPoint(theta, p) {
    return [Math.cos(theta) * p.r, p.y, Math.sin(theta) * p.r];
  }

  /* -------------------------------------------------------------- the parts
   * Boxes and tubes are small, flat-shaded solids. They are drawn with a normal
   * that is resolved to point away from their own centre, so a base plate never
   * ends up lit from underneath.
   */
  function pushQuad(list, q, ref) {
    const [a, b, c] = q;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / l, n[1] / l, n[2] / l];
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4 - ref[0];
    const cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4 - ref[1];
    const cz = (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4 - ref[2];
    if (n[0] * cx + n[1] * cy + n[2] * cz < 0) n = [-n[0], -n[1], -n[2]];
    list.push({ q, n });
  }

  function box(list, { cx, cy, cz, hx, hy, hz }) {
    const p = (sx, sy, sz) => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
    const c = [cx, cy, cz];
    const X0 = -1, X1 = 1, Y0 = -1, Y1 = 1, Z0 = -1, Z1 = 1;
    pushQuad(list, [p(X0, Y0, Z1), p(X1, Y0, Z1), p(X1, Y1, Z1), p(X0, Y1, Z1)], c);
    pushQuad(list, [p(X1, Y0, Z0), p(X0, Y0, Z0), p(X0, Y1, Z0), p(X1, Y1, Z0)], c);
    pushQuad(list, [p(X1, Y0, Z1), p(X1, Y0, Z0), p(X1, Y1, Z0), p(X1, Y1, Z1)], c);
    pushQuad(list, [p(X0, Y0, Z0), p(X0, Y0, Z1), p(X0, Y1, Z1), p(X0, Y1, Z0)], c);
    pushQuad(list, [p(X0, Y1, Z1), p(X1, Y1, Z1), p(X1, Y1, Z0), p(X0, Y1, Z0)], c);
    pushQuad(list, [p(X0, Y0, Z0), p(X1, Y0, Z0), p(X1, Y0, Z1), p(X0, Y0, Z1)], c);
  }

  function tube(list, { at, dir, len, r, sides = 16, flange = 0 }) {
    const l = Math.hypot(dir[0], dir[1], dir[2]);
    const dz = [dir[0] / l, dir[1] / l, dir[2] / l];
    const up = Math.abs(dz[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let e1 = [
      up[1] * dz[2] - up[2] * dz[1],
      up[2] * dz[0] - up[0] * dz[2],
      up[0] * dz[1] - up[1] * dz[0],
    ];
    const e1l = Math.hypot(e1[0], e1[1], e1[2]);
    e1 = e1.map((c) => c / e1l);
    const e2 = [
      dz[1] * e1[2] - dz[2] * e1[1],
      dz[2] * e1[0] - dz[0] * e1[2],
      dz[0] * e1[1] - dz[1] * e1[0],
    ];
    const ring = (dist, rr) => {
      const ax = [at[0] + dz[0] * dist, at[1] + dz[1] * dist, at[2] + dz[2] * dist];
      const out = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
        out.push([
          ax[0] + e1[0] * u + e2[0] * v,
          ax[1] + e1[1] * u + e2[1] * v,
          ax[2] + e1[2] * u + e2[2] * v,
        ]);
      }
      return out;
    };
    const seg = (r0, r1) => {
      const mid = [
        (r0[0][0] + r1[0][0]) / 2, (r0[0][1] + r1[0][1]) / 2, (r0[0][2] + r1[0][2]) / 2,
      ];
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        pushQuad(list, [r0[i], r0[j], r1[j], r1[i]], mid);
      }
    };
    const r0 = ring(0, r);
    const r1 = ring(len, r);
    seg(r0, r1);
    if (flange > 0) {
      const f0 = ring(len, r * 1.05);
      const f1 = ring(len + flange, r * 1.48);
      const f2 = ring(len + flange, r * 1.42);
      seg(f0, f1);
      seg(f1, f2);
    }
  }

  const NOZZLES = [
    { at: [0, HALF - 0.14, 0], dir: [0, 1, 0], len: 0.36, r: 0.13, flange: 0.035, label: 'TOP NOZZLE' },
    { at: [0.99, 0.3, 0], dir: [1, 0.08, 0], len: 0.46, r: 0.125, flange: 0.04, label: 'INLET' },
    { at: [-0.55, -0.78, 0.62], dir: [-0.42, -0.02, 0.91], len: 0.32, r: 0.09, flange: 0.033, label: 'DRAIN' },
  ];

  // Every nozzle's own faces, so each can be drawn before or after the shell
  const NOZZLE_PARTS = NOZZLES.map((n) => {
    const list = [];
    tube(list, n);
    const tip = [n.at[0] + n.dir[0] * n.len, n.at[1] + n.dir[1] * n.len, n.at[2] + n.dir[2] * n.len];
    const base = [n.at[0], n.at[1], n.at[2]];
    return { list, tip, base, def: n };
  });

  // base plate and saddles, in their own list so they can sit behind the shell
  const STAND = [];
  for (const x of [-0.52, 0.52]) {
    box(STAND, { cx: x, cy: -1.42, cz: 0, hx: 0.07, hy: 0.19, hz: 0.3 });
  }
  box(STAND, { cx: 0, cy: -1.64, cz: 0, hx: 0.86, hy: 0.045, hz: 0.46 });

  /* -------------------------------------------------------------- projection */
  function rot(p) {                     // world -> view, before the divide
    const [x, y, z] = p;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let X = x * cy + z * sy;
    let Z = -x * sy + z * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const Y = y * cp - Z * sp;
    Z = y * sp + Z * cp;
    return [X, Y, Z];
  }

  function rotDir(p) { return rot(p); }

  function project(p) {
    const [X, Y, Z] = rot(p);
    const d = 7.6;
    const f = d / (d - Z * 0.8);
    return [X * f, Y * f, Z];
  }

  /* ------------------------------------------------------------------ render */
  let W = 0, H = 0, DPR = 1, scale = 1, ox = 0, oy = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    DPR = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    W = rect.width || 460; H = rect.height || 430;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    scale = Math.min(W / 4.9, H / 4.55);
    ox = W / 2;
    oy = H / 2 + 10;
  }

  function token(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function S(p) {
    const q = project(p);
    return [ox + q[0] * scale, oy - q[1] * scale, q[2]];
  }

  const LIGHT = norm([-0.42, 0.74, 0.52]);
  const VIEW = [0, 0, 1];
  const HALFV = norm([LIGHT[0] + VIEW[0], LIGHT[1] + VIEW[1], LIGHT[2] + VIEW[2]]);

  function norm(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function hexRgb(hex) {
    const h = hex.replace('#', '');
    const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const out = [
      parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16),
    ];
    return out.map((c) => (Number.isFinite(c) ? c : 128));
  }
  const mix = (a, b, k) => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const css = (c) => 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';

  function draw() {
    if (!ctx) return;

    const ink = token('--ink', '#1a1a1a');
    const rule = token('--rule', '#d9d5cd');
    const ruleStrong = token('--rule-strong', '#b3aea4');
    const streamCol = token('--series-2', '#c2410c');
    const sheet = token('--sheet', '#fbfaf7');

    const sheetRgb = hexRgb(sheet);
    const inkRgb = hexRgb(ink);
    const streamRgb = hexRgb(streamCol);
    const dark = sheetRgb[0] * 0.3 + sheetRgb[1] * 0.6 + sheetRgb[2] * 0.1 < 128;

    // Two steel ramps, one per mode. Daylight steel on paper, instrument steel
    // at night. Not page tokens: the object has to separate from the sheet.
    const ramp = dark
      ? { s: [26, 31, 39], m: [96, 106, 120], h: [196, 204, 216], glint: [235, 242, 255] }
      : { s: [38, 45, 58], m: [132, 141, 155], h: [242, 244, 248], glint: [255, 255, 255] };

    const rampAt = (k) => {
      const u = clamp01(k);
      // a slight gamma on the low end keeps the shadow from going muddy
      return u < 0.5
        ? mix(ramp.s, ramp.m, Math.pow(u / 0.5, 0.85))
        : mix(ramp.m, ramp.h, Math.pow((u - 0.5) / 0.5, 1.25));
    };

    // n is a view-space normal. Returns a ramp parameter and a glint amount.
    const shade = (n) => {
      const diff = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const wrap = 0.5 + 0.5 * n[1];
      const facing = Math.abs(n[2]);
      const rim = Math.pow(1 - facing, 3.0);
      // key dominates, wrap keeps the shadow side legible, rim draws the edge
      const k = 0.06 + diff * 0.98 + wrap * 0.12 + rim * 0.26;
      const spec = diff > 0
        ? Math.pow(Math.max(0, n[0] * HALFV[0] + n[1] * HALFV[1] + n[2] * HALFV[2]), 30) * 1.1
        : 0;
      return { k: clamp01(k), spec: clamp01(spec) };
    };

    const colourOf = (sh) => mix(rampAt(sh.k), ramp.glint, sh.spec * 0.75);

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = sheet;
    ctx.fillRect(0, 0, W, H);

    /* --- ground: soft shadow, construction ellipse, centre line -------------- */
    const base = S([0, -1.8, 0]);
    const rx = 1.15 * scale, ry = 0.31 * scale;

    const g = ctx.createRadialGradient(base[0], base[1], rx * 0.15, base[0], base[1], rx);
    g.addColorStop(0, 'rgba(' + inkRgb.join(',') + ',0.16)');
    g.addColorStop(0.55, 'rgba(' + inkRgb.join(',') + ',0.07)');
    g.addColorStop(1, 'rgba(' + inkRgb.join(',') + ',0)');
    ctx.save();
    ctx.translate(base[0], base[1]);
    ctx.scale(1, ry / rx);
    ctx.translate(-base[0], -base[1]);
    ctx.beginPath();
    ctx.arc(base[0], base[1], rx, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.ellipse(base[0], base[1], rx * 0.99, ry, 0, 0, Math.PI * 2);
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = ruleStrong;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    const topC = S([0, 2.12, 0]);
    const botC = S([0, -2.12, 0]);
    ctx.beginPath();
    ctx.moveTo(topC[0], topC[1]);
    ctx.lineTo(botC[0], botC[1]);
    ctx.setLineDash([12, 3, 2, 3]);
    ctx.strokeStyle = 'rgba(' + inkRgb.join(',') + ',0.26)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.setLineDash([]);

    /* --- nozzles: those on the far side of the shell go down first ----------- */
    const visibleHalf = (part) => {
      const b = part.base;
      const radial = [b[0], 0, b[2]];
      const l = Math.hypot(radial[0], radial[2]);
      if (l < 1e-3) return true;                    // top nozzle: always on axis
      const v = rot([radial[0] / l, 0, radial[2] / l]);
      return v[2] > -0.15;
    };
    const frontParts = NOZZLE_PARTS.filter(visibleHalf);
    const backParts = NOZZLE_PARTS.filter((p) => !visibleHalf(p));

    const paintSolid = (list) => {
      const faces = list.map((f) => {
        let d = 0;
        for (let i = 0; i < 4; i++) d += project(f.q[i])[2];
        return { q: f.q, n: f.n, d: d / 4 };
      }).sort((a, b) => a.d - b.d);
      for (const f of faces) {
        const nv = rotDir(f.n);
        const sh = shade(nv);
        const p0 = S(f.q[0]);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        for (let i = 1; i < 4; i++) {
          const p = S(f.q[i]);
          ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath();
        const col = colourOf(sh);
        ctx.fillStyle = css(col);
        ctx.fill();
        ctx.strokeStyle = css(col);
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }
    };

    paintSolid(backParts.reduce((a, p) => a.concat(p.list), []));
    paintSolid(STAND);

    /* --- the shell: one silhouette path, one fill ---------------------------
     * Per-band fills leave antialiased hairlines between bands no matter how
     * carefully they are padded, so the body is drawn as a single closed path.
     * The shading it needs is horizontal (across the turned surface), which a
     * linear gradient carries exactly, with the analytic normal deciding each
     * stop. Height is handled by a second, translucent gradient laid on top.
     */
    const K = 140;
    const pMidBody = profile(0.5);

    // left and right silhouette angles at mid height
    const frontAt = (th) => rot(bodyNormal(th, pMidBody))[2] > 0;
    let thA = 0, thB = 0;
    {
      let s0 = -1;
      for (let k = 0; k <= 720; k++) {
        const th = (k / 720) * Math.PI * 2;
        if (frontAt(th)) { s0 = th; break; }
      }
      const edge = (inside, outside) => {
        let lo = inside, hi = outside;
        for (let r = 0; r < 24; r++) {
          const mid = (lo + hi) / 2;
          if (frontAt(mid) === frontAt(lo)) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
      };
      thA = edge(s0, s0 - 0.02);
      // walk forward until the surface turns away
      let last = s0;
      for (let k = 1; k <= 720; k++) {
        const th = s0 + (k / 720) * Math.PI * 2;
        if (!frontAt(th)) { thB = edge(last, th); break; }
        last = th;
      }
    }

    // the silhouette: the visible arc at each height, from thA round to thB
    const BANDS = 90, ARC = 60;
    const leftEdge = [], rightEdge = [];
    for (let i = 0; i <= BANDS; i++) {
      const v = i / BANDS;
      const pv = profile(v);
      leftEdge.push(S(bodyPoint(thA, pv)));
      rightEdge.push(S(bodyPoint(thB, pv)));
    }
    ctx.beginPath();
    ctx.moveTo(leftEdge[0][0], leftEdge[0][1]);
    for (let i = 1; i <= BANDS; i++) ctx.lineTo(leftEdge[i][0], leftEdge[i][1]);
    for (let i = BANDS; i >= 0; i--) ctx.lineTo(rightEdge[i][0], rightEdge[i][1]);
    ctx.closePath();

    // horizontal gradient across the visible arc, stops from the true normal
    const gl = S(bodyPoint(thA, pMidBody));
    const gr = S(bodyPoint(thB, pMidBody));
    const grad = ctx.createLinearGradient(gl[0], gl[1], gr[0], gr[1]);
    const STOPS = 14;
    for (let gI = 0; gI <= STOPS; gI++) {
      const f = gI / STOPS;
      const th = thA + (thB - thA) * f;
      grad.addColorStop(f, css(colourOf(shade(rotDir(bodyNormal(th, pMidBody))))));
    }

    // height term: the caps turn away from the key, so darken both ends
    const topP = S([0, 1.7, 0]);
    const botP = S([0, -1.7, 0]);
    const vg = ctx.createLinearGradient(0, topP[1], 0, botP[1]);
    const ic = inkRgb.join(',');
    vg.addColorStop(0, 'rgba(' + ic + ',0.14)');
    vg.addColorStop(0.17, 'rgba(' + ic + ',0.00)');
    vg.addColorStop(0.70, 'rgba(' + ic + ',0.00)');
    vg.addColorStop(1, 'rgba(' + ic + ',0.20)');

    ctx.fillStyle = grad;
    ctx.fill();
    ctx.fillStyle = vg;
    ctx.fill();

    /* --- nozzles and stream, in front of the shell --------------------------- */
    paintSolid(frontParts.reduce((a, p) => a.concat(p.list), []));

    const nz = NOZZLES[1];
    if (flow > 0.01) {
      const aP = S(nz.at);
      const bP = S([nz.at[0] + nz.dir[0] * nz.len * 0.82, nz.at[1] + nz.dir[1] * nz.len * 0.82, nz.at[2] + nz.dir[2] * nz.len * 0.82]);
      const barrelR = nz.r * scale * 0.46;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(aP[0], aP[1] - barrelR);
      ctx.lineTo(bP[0], bP[1] - barrelR);
      ctx.lineTo(bP[0], bP[1] + barrelR);
      ctx.lineTo(aP[0], aP[1] + barrelR);
      ctx.closePath();
      ctx.clip();
      for (let i = 0; i < 10; i++) {
        const ph = ((t * (0.3 + flow * 0.9) + i / 10) % 1);
        const px = aP[0] + (bP[0] - aP[0]) * ph;
        const py = aP[1] + (bP[1] - aP[1]) * ph;
        ctx.beginPath();
        ctx.arc(px, py, 1.2 + flow * 1.5, 0, Math.PI * 2);
        ctx.fillStyle = css(streamRgb);
        ctx.globalAlpha = 0.2 + 0.75 * Math.sin(ph * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    /* --- callouts ------------------------------------------------------------ */
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';
    for (const part of frontParts.concat(backParts)) {
      const n2 = part.def;
      if (!n2.label) continue;
      const behind = backParts.indexOf(part) >= 0;
      if (behind) continue;
      const tip = S(part.tip);
      const right = tip[0] > ox;
      const side = right ? 1 : -1;
      const lx = tip[0] + side * 22;
      const ly = tip[1] - 26;
      ctx.beginPath();
      ctx.moveTo(tip[0], tip[1]);
      ctx.lineTo(lx, ly);
      ctx.lineTo(lx + side * 14, ly);
      ctx.strokeStyle = ruleStrong;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], 1.7, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.textAlign = right ? 'left' : 'right';
      ctx.fillText(n2.label, lx + side * 18, ly - 1);
    }

    // the sheet's own mark: a faint rule under the figure
    const fl = S([0, -1.95, 0]);
    ctx.beginPath();
    ctx.moveTo(fl[0] - 1.35 * scale, fl[1]);
    ctx.lineTo(fl[0] + 1.35 * scale, fl[1]);
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  /* ------------------------------------------------------------------ frame */
  function frame() {
    t += 1 / 60;
    if (!dragging && !reduceMotion) yaw += 0.0013;
    draw();
    if (!reduceMotion) requestAnimationFrame(frame);
  }

  /* -------------------------------------------------------------- interaction */
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX; lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = 'grabbing';
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.01;
    pitch = Math.max(-0.6, Math.min(0.6, pitch + (e.clientY - lastY) * 0.005));
    lastX = e.clientX; lastY = e.clientY;
    if (reduceMotion) draw();
  });
  const stop = (e) => {
    dragging = false;
    canvas.style.cursor = 'grab';
    if (e && e.pointerId !== undefined && canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('lostpointercapture', () => { dragging = false; });

  canvas.addEventListener('keydown', (e) => {
    const step = 0.12;
    if (e.key === 'ArrowLeft') yaw -= step;
    else if (e.key === 'ArrowRight') yaw += step;
    else if (e.key === 'ArrowUp') pitch = Math.min(0.6, pitch + step);
    else if (e.key === 'ArrowDown') pitch = Math.max(-0.6, pitch - step);
    else return;
    e.preventDefault();
    if (reduceMotion) draw();
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('#theme-toggle') && reduceMotion) setTimeout(draw, 0);
  });

  window.VesselScene = {
    setFlow(v) {
      flow = Math.max(0, Math.min(1, v));
      if (reduceMotion) draw();
    },
  };

  window.addEventListener('resize', () => { resize(); draw(); });
  resize();
  frame();
})();
