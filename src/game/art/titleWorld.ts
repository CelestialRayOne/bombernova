// The main menu's world (owner, 2026-12-16: a physical place, not the space grid): a rooftop of a futuristic outpost
// at dusk, its parapet the cadet leans on, and beyond it a wide valley under a neon sunset where his bombs go off.
// Painted once per screen size into a few big textures (src/game/scenes/TitleScene.ts places and animates them).
import { type C2D, type RGB, glow, hex, lgrad, radial, rgba, rng, rr, shade, stripes, vgrad } from './paint';

/** Where things are, as fractions of the screen height (shared by the painters and the scene). */
export const TITLE_LAYOUT = {
  horizon: 0.5,
  wallTop: 0.615,
  wallBottom: 0.79,
} as const;

const INK = 'rgba(8,10,26,0.95)';

/** Sky, sun, far mountains, the far city and the valley floor down to the parapet: one texture, w x h. */
export function paintTitleFar(ctx: C2D, w: number, h: number, sunX: number): void {
  const hz = h * TITLE_LAYOUT.horizon;
  const r = rng(7741);
  // Sky: night up high, a neon sunset at the horizon.
  ctx.fillStyle = vgrad(ctx, 0, hz, [[0, hex('#070a24')], [0.38, hex('#24105a')], [0.66, hex('#7a1f78')], [0.86, hex('#d8436e')], [1, hex('#ff9a48')]]);
  ctx.fillRect(0, 0, w, hz + 2);
  // Faint high clouds catching the last light.
  for (let k = 0; k < 7; k++) {
    const cy = hz * (0.5 + r() * 0.38);
    const cx = r() * w;
    const cw = w * (0.18 + r() * 0.25);
    const ch = h * (0.008 + r() * 0.012);
    ctx.fillStyle = lgrad(ctx, cx - cw / 2, 0, cx + cw / 2, 0, [[0, hex('#ff7ab8'), 0], [0.5, hex('#ffb0d0'), 0.16], [1, hex('#ff7ab8'), 0]]);
    rr(ctx, cx - cw / 2, cy, cw, ch, ch / 2);
    ctx.fill();
  }
  // The sun, low behind the mountains: synthwave bands cut out of its lower half.
  const sr = h * 0.2;
  const sy = hz + sr * 0.1;
  glow(ctx, sunX, sy, sr * 2.2, hex('#ff5a9a'), 0.35);
  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sy, sr, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = vgrad(ctx, sy - sr, sy + sr, [[0, hex('#fff2a0')], [0.45, hex('#ffb04a')], [1, hex('#ff3f8a')]]);
  ctx.fillRect(sunX - sr, sy - sr, sr * 2, sr * 2);
  for (let k = 0; k < 7; k++) {
    const by = sy - sr * 0.15 + k * k * sr * 0.022 + k * sr * 0.09;
    ctx.clearRect(sunX - sr, by, sr * 2, sr * (0.025 + k * 0.012));
  }
  ctx.restore();
  // Far mountains, two layers: pale with the haze, then darker with a hot rim of light on the ridges.
  const ridge = (base: number, amp: number, seed: number, fill: string | CanvasGradient, rim: string | null): void => {
    const rr2 = rng(seed);
    const pts: [number, number][] = [];
    let x = -20;
    while (x < w + 40) {
      pts.push([x, base - amp * (0.25 + rr2() * 0.75)]);
      x += w * (0.025 + rr2() * 0.05);
    }
    ctx.beginPath();
    ctx.moveTo(-20, hz + 4);
    for (const [px, py] of pts) ctx.lineTo(px, py);
    ctx.lineTo(w + 40, hz + 4);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (rim) {
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.strokeStyle = rim;
      ctx.lineWidth = Math.max(1.5, h * 0.0022);
      ctx.stroke();
    }
  };
  ridge(hz, h * 0.07, 91, vgrad(ctx, hz - h * 0.08, hz, [[0, hex('#a0408a'), 0.9], [1, hex('#c8508a'), 0.95]]), null);
  ridge(hz + 2, h * 0.045, 173, vgrad(ctx, hz - h * 0.05, hz, [[0, hex('#3a1450')], [1, hex('#51205e')]]), rgba(hex('#ff8ac0'), 0.75));
  // The far city on the left: thin towers with lit windows and red warning lights.
  const towers = 18;
  for (let k = 0; k < towers; k++) {
    const tx = w * 0.015 + (k / towers) * w * 0.3 + r() * w * 0.012;
    const tw = w * (0.006 + r() * 0.012);
    const th = h * (0.02 + r() * r() * 0.12);
    ctx.fillStyle = rgba(hex('#1c0c34'), 0.96);
    ctx.fillRect(tx, hz - th, tw, th + 2);
    ctx.fillStyle = rgba(hex('#ffd27a'), 0.65);
    for (let wy = hz - th + h * 0.006; wy < hz - h * 0.004; wy += h * 0.009) {
      if (r() < 0.55) ctx.fillRect(tx + tw * 0.25, wy, Math.max(1, tw * 0.18), Math.max(1, h * 0.0025));
      if (r() < 0.55) ctx.fillRect(tx + tw * 0.6, wy, Math.max(1, tw * 0.18), Math.max(1, h * 0.0025));
    }
    if (th > h * 0.07) glow(ctx, tx + tw / 2, hz - th - h * 0.004, h * 0.008, hex('#ff3a4a'), 0.9);
  }
  // The valley floor, from the horizon to the parapet: dusty violet, lighter far away, with low mesas and
  // a long road of lights running into the distance.
  const wallTop = h * TITLE_LAYOUT.wallTop;
  ctx.fillStyle = vgrad(ctx, hz, wallTop, [[0, hex('#5a2a6e')], [0.35, hex('#3a1a52')], [1, hex('#1a0e30')]]);
  ctx.fillRect(0, hz, w, wallTop - hz + 4);
  // The sunset's glow on the ground.
  ctx.fillStyle = radial(ctx, sunX, hz, 0, w * 0.45, [[0, hex('#ff7a9a'), 0.35], [1, hex('#ff7a9a'), 0]]);
  ctx.fillRect(0, hz, w, wallTop - hz);
  for (let k = 0; k < 9; k++) {
    const mx = r() * w;
    const my = hz + (wallTop - hz) * (0.12 + r() * 0.6);
    const mw = w * (0.03 + r() * 0.06) * (0.5 + (my - hz) / (wallTop - hz));
    const mh = (my - hz) * (0.08 + r() * 0.12);
    ctx.beginPath();
    ctx.moveTo(mx - mw / 2, my);
    ctx.lineTo(mx - mw * 0.32, my - mh);
    ctx.lineTo(mx + mw * 0.3, my - mh * 0.92);
    ctx.lineTo(mx + mw / 2, my);
    ctx.closePath();
    ctx.fillStyle = rgba(hex('#2a1240'), 0.85);
    ctx.fill();
    ctx.strokeStyle = rgba(hex('#ff8ac0'), 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx - mw * 0.32, my - mh);
    ctx.lineTo(mx + mw * 0.3, my - mh * 0.92);
    ctx.stroke();
  }
  // The road: lights in pairs, closer together far away.
  const vx = w * 0.36;
  for (let k = 0; k < 26; k++) {
    const t = (k / 26) ** 1.8;
    const y = hz + 2 + t * (wallTop - hz);
    const spread = w * (0.004 + t * 0.12);
    const s = Math.max(1, h * (0.0015 + t * 0.004));
    ctx.fillStyle = rgba(hex('#fff0c0'), 0.8);
    ctx.fillRect(vx - spread - s, y, s * 2, s);
    ctx.fillStyle = rgba(hex('#ff5a6a'), 0.8);
    ctx.fillRect(vx + spread - s, y, s * 2, s);
  }
}

/** The parapet and the rooftop floor below it: one texture, w x h (transparent above the parapet). */
export function paintTitleNear(ctx: C2D, w: number, h: number): void {
  const top = h * TITLE_LAYOUT.wallTop;
  const bot = h * TITLE_LAYOUT.wallBottom;
  const wallH = bot - top;
  // The parapet: gunmetal panels, a capping rail with a cyan light strip, warning stripes at the foot.
  ctx.fillStyle = vgrad(ctx, top, bot, [[0, hex('#3a4466')], [0.15, hex('#2a3352')], [1, hex('#161c33')]]);
  ctx.fillRect(0, top, w, wallH);
  const panel = Math.max(60, w * 0.085);
  for (let x = 0; x < w; x += panel) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, top + wallH * 0.14, Math.max(2, h * 0.003), wallH * 0.74);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + Math.max(2, h * 0.003), top + wallH * 0.14, Math.max(1, h * 0.0015), wallH * 0.74);
    // Rivets.
    for (const ry of [0.22, 0.78]) {
      ctx.fillStyle = rgba(hex('#8090b8'), 0.6);
      ctx.beginPath();
      ctx.arc(x + panel * 0.12, top + wallH * ry, Math.max(1.5, h * 0.0028), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Recessed vents in some panels.
  const r = rng(5531);
  for (let x = panel * 0.5; x < w; x += panel * (2 + Math.floor(r() * 2))) {
    rr(ctx, x, top + wallH * 0.36, panel * 0.5, wallH * 0.3, Math.max(2, h * 0.004));
    ctx.fillStyle = rgba(hex('#0b0f20'), 0.9);
    ctx.fill();
    for (let k = 1; k < 5; k++) {
      ctx.fillStyle = rgba(hex('#56628c'), 0.5);
      ctx.fillRect(x + panel * 0.04, top + wallH * (0.36 + k * 0.06), panel * 0.42, Math.max(1, h * 0.002));
    }
  }
  // Capping rail.
  const cap = wallH * 0.14;
  ctx.fillStyle = lgrad(ctx, 0, top - cap * 0.3, 0, top + cap, [[0, hex('#7a88b8')], [0.4, hex('#4a5682')], [1, hex('#2a3256')]]);
  ctx.fillRect(0, top - cap * 0.3, w, cap * 1.3);
  ctx.fillStyle = INK;
  ctx.fillRect(0, top + cap - Math.max(1, h * 0.002), w, Math.max(2, h * 0.003));
  // The light strip along the rail.
  ctx.fillStyle = rgba(hex('#3ee8ff'), 0.95);
  ctx.fillRect(0, top + cap * 0.35, w, Math.max(2, h * 0.004));
  ctx.fillStyle = lgrad(ctx, 0, top - cap, 0, top + cap * 1.5, [[0, hex('#3ee8ff'), 0], [0.5, hex('#3ee8ff'), 0.25], [1, hex('#3ee8ff'), 0]]);
  ctx.fillRect(0, top - cap, w, cap * 2.5);
  // Warning stripes at the foot of the wall.
  const sh = wallH * 0.1;
  stripes(ctx, 0, bot - sh, w, sh, hex('#ffc93c'), hex('#1a1a26'), Math.max(8, h * 0.014));
  ctx.fillStyle = INK;
  ctx.fillRect(0, bot - sh - Math.max(1, h * 0.002), w, Math.max(2, h * 0.003));
  // The rooftop floor: metal deck plates, seams running towards the valley, a sheen of sunset near the wall.
  ctx.fillStyle = vgrad(ctx, bot, h, [[0, hex('#2c3458')], [0.3, hex('#20274a')], [1, hex('#0e1226')]]);
  ctx.fillRect(0, bot, w, h - bot);
  ctx.fillStyle = vgrad(ctx, bot, bot + (h - bot) * 0.4, [[0, hex('#ff7aa8'), 0.18], [1, hex('#ff7aa8'), 0]]);
  ctx.fillRect(0, bot, w, (h - bot) * 0.4);
  const vx = w * 0.5;
  const vy = h * TITLE_LAYOUT.horizon;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = Math.max(1.5, h * 0.0025);
  for (let k = -9; k <= 9; k++) {
    const xb = vx + k * w * 0.16;
    const t = (bot - vy) / (h - vy);
    ctx.beginPath();
    ctx.moveTo(vx + (xb - vx) * t, bot);
    ctx.lineTo(xb, h);
    ctx.stroke();
  }
  for (const f of [0.12, 0.3, 0.55, 0.88]) {
    const y = bot + (h - bot) * f;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, y, w, Math.max(1.5, h * 0.0025));
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(0, y + Math.max(1.5, h * 0.0025), w, Math.max(1, h * 0.0015));
  }
}

/** A stack of supply crates with the bomb mark (s = scale: about the crate's width). */
export function paintCrates(ctx: C2D, w: number, h: number): void {
  const crate = (x: number, y: number, cw: number, ch: number, tone: number) => {
    rr(ctx, x, y, cw, ch, cw * 0.06);
    ctx.fillStyle = lgrad(ctx, x, y, x + cw, y + ch, [[0, shade(hex('#4a5a8a'), tone)], [1, shade(hex('#232a4a'), tone)]]);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, cw * 0.025);
    ctx.stroke();
    stripes(ctx, x + cw * 0.06, y + ch * 0.08, cw * 0.88, ch * 0.12, hex('#ffc93c'), hex('#1a1a26'), cw * 0.05);
    // The bomb mark.
    const bx = x + cw / 2;
    const by = y + ch * 0.6;
    ctx.fillStyle = rgba(hex('#0a0e20'), 0.85);
    ctx.beginPath();
    ctx.arc(bx, by, cw * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(bx - cw * 0.04, by - cw * 0.24, cw * 0.08, cw * 0.08);
    ctx.strokeStyle = rgba(hex('#3ee8ff'), 0.8);
    ctx.lineWidth = Math.max(1.5, cw * 0.018);
    ctx.beginPath();
    ctx.arc(bx, by, cw * 0.22, 0, Math.PI * 2);
    ctx.stroke();
  };
  crate(w * 0.02, h * 0.42, w * 0.56, h * 0.56, 0);
  crate(w * 0.44, h * 0.5, w * 0.54, h * 0.48, -0.12);
  crate(w * 0.2, h * 0.02, w * 0.5, h * 0.42, 0.1);
}

/** An antenna mast with a dish (the blinking light is a separate glow). */
export function paintAntenna(ctx: C2D, w: number, h: number): void {
  const x = w * 0.5;
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, w * 0.08);
  ctx.beginPath();
  ctx.moveTo(x, h);
  ctx.lineTo(x, h * 0.08);
  ctx.stroke();
  ctx.strokeStyle = rgba(hex('#7a88b8'));
  ctx.lineWidth = Math.max(1.5, w * 0.04);
  ctx.beginPath();
  ctx.moveTo(x, h);
  ctx.lineTo(x, h * 0.08);
  ctx.stroke();
  // Cross bars.
  for (let y = h * 0.2; y < h; y += h * 0.12) {
    ctx.strokeStyle = rgba(hex('#56628c'));
    ctx.lineWidth = Math.max(1, w * 0.025);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.12, y);
    ctx.lineTo(x + w * 0.12, y + h * 0.05);
    ctx.stroke();
  }
  // Dish.
  ctx.beginPath();
  ctx.ellipse(x - w * 0.18, h * 0.32, w * 0.3, w * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = lgrad(ctx, x - w * 0.5, h * 0.2, x, h * 0.45, [[0, hex('#c6d0f0')], [1, hex('#5a668e')]]);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, w * 0.03);
  ctx.stroke();
}

/**
 * The pillar the cadet leans on (owner, 2026-12-16): a light pylon of the outpost, w x h, standing on its base at the
 * bottom. Backlit by the sunset: the face in shade, a warm rim of light down the left edge, a cool one on the right
 * from its own light strip, panels, vents and bolts, warning stripes on the plinth and a beacon housing on top (the
 * blinking light itself is a separate glow).
 */
export function paintPillar(ctx: C2D, w: number, h: number): void {
  const capH = h * 0.075;
  const baseH = h * 0.085;
  const x0 = w * 0.13;
  const x1 = w * 0.87;
  const sw = x1 - x0;
  const lw = Math.max(2, w * 0.022);
  // The shaft.
  ctx.fillStyle = lgrad(ctx, x0, 0, x1, 0, [[0, hex('#4a3f72')], [0.12, hex('#2c3356')], [0.55, hex('#232a4a')], [0.9, hex('#1a2040')], [1, hex('#2a4a70')]]);
  ctx.fillRect(x0, capH, sw, h - capH - baseH);
  // Light falling off towards the floor.
  ctx.fillStyle = vgrad(ctx, capH, h - baseH, [[0, hex('#ffffff'), 0.04], [0.6, hex('#000000'), 0], [1, hex('#000010'), 0.35]]);
  ctx.fillRect(x0, capH, sw, h - capH - baseH);
  // Rim light: the sunset down the left edge, the strip's cyan on the right.
  ctx.fillStyle = vgrad(ctx, capH, h - baseH, [[0, hex('#ff9ac8'), 0.75], [1, hex('#ff7ab8'), 0.25]]);
  ctx.fillRect(x0, capH, Math.max(2, w * 0.03), h - capH - baseH);
  ctx.fillStyle = rgba(hex('#3ee8ff'), 0.35);
  ctx.fillRect(x1 - Math.max(2, w * 0.025), capH, Math.max(2, w * 0.025), h - capH - baseH);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(x0, capH, sw, h - capH - baseH);
  // Panels: seams, bolts, a vent or a small display in some of them.
  const panels = 6;
  const ph = (h - capH - baseH) / panels;
  const r = rng(9137);
  for (let k = 0; k < panels; k++) {
    const py = capH + k * ph;
    if (k) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x0, py - lw * 0.5, sw, lw);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(x0, py + lw * 0.5, sw, Math.max(1, lw * 0.5));
    }
    for (const [bx, by] of [[0.14, 0.12], [0.86, 0.12], [0.14, 0.88], [0.86, 0.88]] as const) {
      ctx.fillStyle = rgba(hex('#8a96c0'), 0.55);
      ctx.beginPath();
      ctx.arc(x0 + sw * bx, py + ph * by, Math.max(1.5, w * 0.022), 0, Math.PI * 2);
      ctx.fill();
    }
    const kind = k === 1 ? 'screen' : k === 3 || (k === 5 && r() < 0.6) ? 'vent' : 'plain';
    if (kind === 'vent') {
      rr(ctx, x0 + sw * 0.22, py + ph * 0.3, sw * 0.56, ph * 0.4, Math.max(2, w * 0.03));
      ctx.fillStyle = rgba(hex('#0b0f20'), 0.9);
      ctx.fill();
      for (let s = 1; s < 6; s++) {
        ctx.fillStyle = rgba(hex('#56628c'), 0.55);
        ctx.fillRect(x0 + sw * 0.26, py + ph * (0.3 + s * 0.065), sw * 0.48, Math.max(1, h * 0.0016));
      }
    } else if (kind === 'screen') {
      // A small display with a warning glyph, its glow spilling on the panel.
      const sx = x0 + sw * 0.24;
      const sy = py + ph * 0.26;
      const sW = sw * 0.52;
      const sH = ph * 0.46;
      glow(ctx, sx + sW / 2, sy + sH / 2, sW * 0.9, hex('#ff3fa4'), 0.22);
      rr(ctx, sx, sy, sW, sH, Math.max(2, w * 0.025));
      ctx.fillStyle = rgba(hex('#1a0820'), 1);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw * 0.8;
      ctx.stroke();
      ctx.fillStyle = rgba(hex('#ff5ab8'), 0.95);
      ctx.beginPath();
      ctx.moveTo(sx + sW / 2, sy + sH * 0.2);
      ctx.lineTo(sx + sW * 0.78, sy + sH * 0.78);
      ctx.lineTo(sx + sW * 0.22, sy + sH * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = rgba(hex('#1a0820'), 1);
      ctx.fillRect(sx + sW / 2 - sW * 0.035, sy + sH * 0.38, sW * 0.07, sH * 0.22);
      ctx.fillRect(sx + sW / 2 - sW * 0.035, sy + sH * 0.65, sW * 0.07, sH * 0.07);
    }
  }
  // The light strip running down the face.
  const lx = x0 + sw * 0.72;
  ctx.fillStyle = lgrad(ctx, lx - w * 0.12, 0, lx + w * 0.12, 0, [[0, hex('#3ee8ff'), 0], [0.5, hex('#3ee8ff'), 0.3], [1, hex('#3ee8ff'), 0]]);
  ctx.fillRect(lx - w * 0.12, capH, w * 0.24, h - capH - baseH);
  ctx.fillStyle = rgba(hex('#3ee8ff'), 0.95);
  ctx.fillRect(lx - Math.max(1.5, w * 0.012), capH + ph * 0.1, Math.max(3, w * 0.024), h - capH - baseH - ph * 0.2);
  ctx.fillStyle = 'rgba(230,255,255,0.9)';
  ctx.fillRect(lx - Math.max(0.75, w * 0.005), capH + ph * 0.1, Math.max(1.5, w * 0.01), h - capH - baseH - ph * 0.2);
  // The cap: a wider housing with a chamfered top and the beacon's lens.
  ctx.beginPath();
  ctx.moveTo(w * 0.06, capH);
  ctx.lineTo(w * 0.06, capH * 0.45);
  ctx.lineTo(w * 0.2, capH * 0.12);
  ctx.lineTo(w * 0.8, capH * 0.12);
  ctx.lineTo(w * 0.94, capH * 0.45);
  ctx.lineTo(w * 0.94, capH);
  ctx.closePath();
  ctx.fillStyle = lgrad(ctx, 0, 0, 0, capH, [[0, hex('#8a96c8')], [0.5, hex('#4a5682')], [1, hex('#2a3256')]]);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.stroke();
  rr(ctx, w * 0.36, capH * 0.28, w * 0.28, capH * 0.42, Math.max(2, w * 0.04));
  ctx.fillStyle = rgba(hex('#3a0a24'), 1);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.stroke();
  // The plinth: wider, warning stripes, a dark lip where it meets the floor.
  const by = h - baseH;
  ctx.fillStyle = lgrad(ctx, 0, by, 0, h, [[0, hex('#5a6894')], [0.25, hex('#333d64')], [1, hex('#161c33')]]);
  ctx.fillRect(0, by, w, baseH);
  stripes(ctx, w * 0.06, by + baseH * 0.3, w * 0.88, baseH * 0.32, hex('#ffc93c'), hex('#1a1a26'), Math.max(6, w * 0.07));
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.strokeRect(0, by, w, baseH);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(0, by, w, Math.max(1.5, lw * 0.6));
}

/** The bomb as a glowing wireframe (digistruct), same size and centre as bomb_normal (a T x T texture, scale k). */
export function paintBombWire(ctx: C2D, T: number, color: RGB): void {
  const cx = T / 2;
  const cy = T * 0.56;
  const r = 31;
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.lineWidth = 2.2;
  ctx.shadowColor = rgba(color, 0.9);
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // Latitudes and longitudes.
  for (const k of [-0.6, -0.2, 0.2, 0.6]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy + k * r, r * Math.sqrt(1 - k * k), r * 0.22 * Math.sqrt(1 - k * k), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const k of [0.35, 0.75]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * k, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // The collar.
  ctx.strokeRect(cx - 9, cy - r - 6, 18, 11);
  ctx.shadowBlur = 0;
}
