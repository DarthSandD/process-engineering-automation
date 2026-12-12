/**
 * The hero figure: an interactive 3D pressure vessel, drawn on a 2D canvas with
 * a hand-written projection. No WebGL, no library, no build step.
 *
 * Why a vessel: it is the object a process engineer already pictures, and it is
 * the one thing on this page that is a shape rather than a number. Why canvas
 * and not three.js: the whole site is dependency-free and opens offline, and a
 * single lit mesh with a depth sort does not need a scene graph. The trade-off
 * is honest: no shadows, no post-processing, no textures. What it does have is
 * a real projection, real painter's-order depth, and a nozzle that reacts to
 * flow because the geometry is the input.
 *
 * Interaction: drag to orbit, and the vessel's flow input drives the stream
 * through the nozzle. It respects prefers-reduced-motion by rendering one
 * static frame instead of animating.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('vessel');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ state */
  let yaw = -0.5;              // radians, around the vertical axis
  let pitch = 0.18;           // radians, tilt
  let dragging = false;
  let lastX = 0, lastY = 0;
  let flow = 1;               // 0..1, set from the calculator
  let t = 0;


  /** An axis-aligned box, as six quads. Used for supports and the base plate. */
  function box({ cx, cy, cz, hx, hy, hz }) {
    const p = (sx, sy, sz) => [cx + sx * hx, cy + sy * hy, cz + sz * hz];
    const X0 = -1, X1 = 1, Y0 = -1, Y1 = 1, Z0 = -1, Z1 = 1;
    STRIPS.push([p(X0, Y0, Z1), p(X1, Y0, Z1), p(X1, Y1, Z1), p(X0, Y1, Z1)]);
    STRIPS.push([p(X1, Y0, Z0), p(X0, Y0, Z0), p(X0, Y1, Z0), p(X1, Y1, Z0)]);
    STRIPS.push([p(X1, Y0, Z1), p(X1, Y0, Z0), p(X1, Y1, Z0), p(X1, Y1, Z1)]);
    STRIPS.push([p(X0, Y0, Z0), p(X0, Y0, Z1), p(X0, Y1, Z1), p(X0, Y1, Z0)]);
    STRIPS.push([p(X0, Y1, Z1), p(X1, Y1, Z1), p(X1, Y1, Z0), p(X0, Y1, Z0)]);
    STRIPS.push([p(X0, Y0, Z0), p(X1, Y0, Z0), p(X1, Y0, Z1), p(X0, Y0, Z1)]);
  }

  /* --------------------------------------------------------------- geometry
   * A pressure vessel as quad strips, so each face carries a real normal and
   * the lighting has something to compute. Radius 1, body half-height 1.3.
   * Rotational segments are coarse on purpose: coarse facets read as drawn
   * geometry, and smoothing them would put us back at the blob.
   */
  const SEG = 44;
  const RINGS = 22;
  const STRIPS = [];          // each: array of 4 [x,y,z] corners

  function ringAt(v) {        // v 0..1 up the axis -> radius and height
    const ang = (v - 0.5) * Math.PI * 0.94;
    return {
      y: Math.sin(ang) * 1.55,
      r: Math.pow(Math.cos(ang), 0.5),
    };
  }

  for (let i = 0; i < RINGS - 1; i++) {
    const a = ringAt(i / (RINGS - 1));
    const b = ringAt((i + 1) / (RINGS - 1));
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * Math.PI * 2;
      const a1 = ((s + 1) / SEG) * Math.PI * 2;
      const c0 = [Math.cos(a0) * a.r, a.y, Math.sin(a0) * a.r];
      const c1 = [Math.cos(a1) * a.r, a.y, Math.sin(a1) * a.r];
      const d0 = [Math.cos(a0) * b.r, b.y, Math.sin(a0) * b.r];
      const d1 = [Math.cos(a1) * b.r, b.y, Math.sin(a1) * b.r];
      STRIPS.push([c0, c1, d1, d0]);
    }
  }

  /**
   * A tube of quads along +axis from a point, with an optional flange ring at
   * the end. Shared by the nozzles, the saddles and the skirt flange so the
   * vessel has one vocabulary of parts rather than three ad-hoc shapes.
   */
  function tube({ at, dir, len, r, sides = 10, flange = 0, into }) {
    const l = Math.hypot(dir[0], dir[1], dir[2]);
    const dz = [dir[0] / l, dir[1] / l, dir[2] / l];
    const up = Math.abs(dz[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let e1 = [
      up[1] * dz[2] - up[2] * dz[1],
      up[2] * dz[0] - up[0] * dz[2],
      up[0] * dz[1] - up[1] * dz[0],
    ];
    const e1l = Math.hypot(...e1);
    e1 = e1.map((c) => c / e1l);
    const e2 = [
      dz[1] * e1[2] - dz[2] * e1[1],
      dz[2] * e1[0] - dz[0] * e1[2],
      dz[0] * e1[1] - dz[1] * e1[0],
    ];
    const ring = (dist, rr) => {
      const out = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const u = Math.cos(a) * rr, v = Math.sin(a) * rr;
        out.push([
          at[0] + dz[0] * dist + e1[0] * u + e2[0] * v,
          at[1] + dz[1] * dist + e1[1] * u + e2[1] * v,
          at[2] + dz[2] * dist + e1[2] * u + e2[2] * v,
        ]);
      }
      return out;
    };
    const r0 = ring(into ? -into : 0, r);
    const r1 = ring(len, r);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      STRIPS.push([r0[i], r0[j], r1[j], r1[i]]);
    }
    if (flange > 0) {
      const f0 = ring(len, r * 1.06);
      const f1 = ring(len + flange, r * 1.55);
      const f2 = ring(len + flange, r * 1.5);
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        STRIPS.push([f0[i], f0[j], f1[j], f1[i]]);
        STRIPS.push([f1[i], f1[j], f2[j], f2[i]]);
      }
    }
  }

  const NOZZLES = [
    { at: [0, 1.34, 0], dir: [0, 1, 0], len: 0.34, r: 0.14, flange: 0.035, label: 'TOP NOZZLE' },
    { at: [0.94, 0.15, 0], dir: [1, 0.12, 0], len: 0.44, r: 0.13, flange: 0.04, label: 'INLET' },
    { at: [-0.6, -0.62, 0.6], dir: [0, 0, 1], len: 0.3, r: 0.095, flange: 0.035, label: 'DRAIN' },
  ];
  NOZZLES.forEach((n) => tube(n));

  // saddles: two box supports under the shell, the way a horizontal vessel
  // would sit, here used as feet so the vessel reads as installed plant
  for (const x of [-0.6, 0.6]) {
    // width runs along z so the saddle reads as a web under the shell
    box({ cx: x, cy: -1.5, cz: 0, hx: 0.075, hy: 0.2, hz: 0.34 });
  }
  // base plate
  box({ cx: 0, cy: -1.72, cz: 0, hx: 0.9, hy: 0.04, hz: 0.5 });

  // skirt flange around the lower shell
  {
    const y = -1.06, rOut = 0.79, rIn = 0.72;
    const N = SEG;
    const top = [], bot = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      top.push([Math.cos(a) * rOut, y + 0.055, Math.sin(a) * rOut]);
      bot.push([Math.cos(a) * rOut, y - 0.055, Math.sin(a) * rOut]);
    }
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      STRIPS.push([top[i], top[j], bot[j], bot[i]]);
    }
  }

  /* -------------------------------------------------------------- projection */
  function project(p) {
    const [x, y, z] = p;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    let X = x * cy + z * sy;
    let Z = -x * sy + z * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const Y = y * cp - Z * sp;
    Z = y * sp + Z * cp;
    const d = 7.4;
    const f = d / (d - Z * 0.8);
    return [X * f, Y * f, Z];
  }

  /* ------------------------------------------------------------------ render */
  let W = 0, H = 0, DPR = 1, scale = 1, ox = 0, oy = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    DPR = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    W = rect.width || 480; H = rect.height || 440;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    scale = Math.min(W / 5.2, H / 4.75);
    ox = W / 2; oy = H / 2 + 16;
  }

  function token(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  // Screen-space point from a vessel-space point.
  function S(p) {
    const q = project(p);
    return [ox + q[0] * scale, oy - q[1] * scale, q[2]];
  }

  // A fixed key light above-left of the camera, in world space.
  const LIGHT = (() => {
    const v = [-0.45, 0.78, 0.62];
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  })();

  function faceNormal(quad) {
    const [a, b, c] = quad;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    return n.map((k) => k / l);
  }

  // Vessel centre, used to decide whether a face points at the camera.
  function outward(quad, normal) {
    const cx = (quad[0][0] + quad[1][0] + quad[2][0] + quad[3][0]) / 4;
    const cy = (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4;
    const cz = (quad[0][2] + quad[1][2] + quad[2][2] + quad[3][2]) / 4;
    const d = normal[0] * cx + normal[1] * cy + normal[2] * cz;
    return d < 0 ? normal.map((k) => -k) : normal;
  }

  function shade(n) {
    // Two-term lighting: a key plus a broad fill. The unlit side is held at a
    // mid tone rather than falling to black, because a vessel that reads as a
    // silhouette loses the facets that make it a drawing.
    const key = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const fill = Math.max(0, n[1] * 0.5 + 0.5) * 0.30;
    return Math.min(1, 0.22 + key * 0.62 + fill);
  }

  function draw() {
    if (!ctx) return;
    const ink = token('--ink', '#1a1a1a');
    const rule = token('--rule', '#d9d5cd');
    const accent = token('--series-1', '#1d4ed8');
    const streamCol = token('--series-2', '#c2410c');
    const sheet = token('--sheet', '#fbfaf7');

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = sheet;
    ctx.fillRect(0, 0, W, H);

    // ink as rgb so it can be mixed toward the sheet
    const rgb = (hex) => {
      const h = hex.replace('#', '');
      const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
      return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
    };
    const mix = (a, b, t2) => [
      Math.round(a[0] + (b[0] - a[0]) * t2),
      Math.round(a[1] + (b[1] - a[1]) * t2),
      Math.round(a[2] + (b[2] - a[2]) * t2),
    ];
    const inkRgb = rgb(ink);
    const sheetRgb = rgb(sheet);

    // the base ellipse the vessel stands on
    const base = S([0, -1.76, 0]);
    ctx.beginPath();
    ctx.ellipse(base[0], base[1], 1.12 * scale, 0.30 * scale, 0, 0, Math.PI * 2);
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);

    // depth-sorted faces, back to front
    const faces = STRIPS.map((quad) => {
      const nrm = outward(quad, faceNormal(quad));
      const depth = quad.reduce((s2, p) => s2 + project(p)[2], 0) / 4;
      return { quad, nrm, depth };
    }).sort((a, b) => a.depth - b.depth);

    for (const { quad, nrm } of faces) {
      const k = shade(nrm);
      const col = mix(sheetRgb, inkRgb, Math.min(0.78, k));
      ctx.beginPath();
      const p0 = S(quad[0]);
      ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < 4; i++) {
        const p = S(quad[i]);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgb(' + col.join(',') + ')';
      ctx.fill();
      // a hairline on each facet: this is what makes it read as a drawing
      ctx.strokeStyle = 'rgba(' + inkRgb.join(',') + ',0.10)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // the stream: dots travelling along the side nozzle, speed from flow
    const nz = NOZZLES[1];
    if (flow > 0.01) {
      const a = S(nz.at);
      const b = S([nz.at[0] + nz.dir[0] * nz.len * 0.85, nz.at[1] + nz.dir[1] * nz.len * 0.85, nz.at[2] + nz.dir[2] * nz.len * 0.85]);
      const barrelR = nz.r * scale * 0.55;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(a[0], a[1] - barrelR);
      ctx.lineTo(b[0], b[1] - barrelR);
      ctx.lineTo(b[0], b[1] + barrelR);
      ctx.lineTo(a[0], a[1] + barrelR);
      ctx.closePath();
      ctx.clip();
      for (let i = 0; i < 9; i++) {
        const ph = ((t * (0.35 + flow * 0.9) + i / 9) % 1);
        const px = a[0] + (b[0] - a[0]) * ph;
        const py = a[1] + (b[1] - a[1]) * ph;
        ctx.beginPath();
        ctx.arc(px, py, 1.3 + flow * 1.6, 0, Math.PI * 2);
        ctx.fillStyle = streamCol;
        ctx.globalAlpha = 0.25 + 0.7 * Math.sin(ph * Math.PI);
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // datum callouts with a leader and a tick
    ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (const n2 of NOZZLES) {
      if (!n2.label) continue;
      const tip = S([n2.at[0] + n2.dir[0] * n2.len, n2.at[1] + n2.dir[1] * n2.len, n2.at[2] + n2.dir[2] * n2.len]);
      const right = tip[0] > ox;
      const side = right ? 1 : -1;
      const lx = tip[0] + side * 26;
      const ly = tip[1] - 30;
      ctx.beginPath();
      ctx.moveTo(tip[0], tip[1]);
      ctx.lineTo(lx, ly);
      ctx.lineTo(lx + side * 16, ly);
      ctx.strokeStyle = rule;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tip[0], tip[1], 1.6, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.textAlign = right ? 'left' : 'right';
      ctx.fillText(n2.label, lx + side * 21, ly - 1);
    }
  }

  /* ------------------------------------------------------------------ frame */
  function frame() {
    t += 1 / 60;
    if (!dragging && !reduceMotion) yaw += 0.0016;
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
    pitch = Math.max(-0.7, Math.min(0.7, pitch + (e.clientY - lastY) * 0.006));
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

  // keyboard: arrows orbit, so the figure is usable without a pointer (R-32)
  canvas.addEventListener('keydown', (e) => {
    const step = 0.12;
    if (e.key === 'ArrowLeft') yaw -= step;
    else if (e.key === 'ArrowRight') yaw += step;
    else if (e.key === 'ArrowUp') pitch = Math.min(0.7, pitch + step);
    else if (e.key === 'ArrowDown') pitch = Math.max(-0.7, pitch - step);
    else return;
    e.preventDefault();
    if (reduceMotion) draw();
  });

  // the theme toggle changes the tokens, so redraw once on demand
  document.addEventListener('click', (e) => {
    if (e.target.closest('#theme-toggle') && reduceMotion) setTimeout(draw, 0);
  });

  /* --------------------------------------------------------- public setting */
  // The calculator pushes its flow through this, so the picture is the input.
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
