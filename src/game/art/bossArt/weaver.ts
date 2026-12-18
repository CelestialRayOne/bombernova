// Warp Weaver (level 30): a floating cosmic loom. A heart-shaped armoured core with a great galaxy eye, inside two
// counter-rotating loom rings; four shuttles orbit it, threads of light woven between them; six thin needle legs
// hang under it, a loom needle from its chin, a gem crown on top. Three views of it (owner, 2026-12-18: four sides,
// as the cadets have): the front (the eye), the back (the loom's machinery: a warp beam with its reel, thread
// spools, vents) and the profile (facing right; the rig mirrors it for left), its rings seen nearly edge-on.
import {
  type C2D, DARK, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet,
  rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';

export const WV_PURPLE: RGB = hex('#c74bff');
export const WV_PINK: RGB = hex('#ff6bd8');
export const WV_CYAN: RGB = hex('#7ff6ff');
const VIOLET: RGB = hex('#7d46d0');
const PLUM: RGB = hex('#3d2468');
/** Silver with a lilac cast: the frame metal, bright against its purple level. */
const LILAC: RGB = hex('#b4aee0');

/** The legs' bone lengths (hip to knee, knee to tip), shared with the rig. */
export const WV_LEG = { upper: 70, lower: 82 } as const;

/** A glowing conduit line (a coloured glow with a hot white core). */
function conduit(ctx: C2D, pts: [number, number][], c: RGB, w = 4): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  path();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + 4;
  ctx.stroke();
  path();
  ctx.strokeStyle = rgba(c, 0.95);
  ctx.lineWidth = w;
  ctx.stroke();
  path();
  ctx.strokeStyle = rgba(shade(c, 0.75), 0.95);
  ctx.lineWidth = Math.max(1, w * 0.35);
  ctx.stroke();
  ctx.restore();
}

/** A torus band between radii r0 and r1, brushed metal, with an ink rim on both edges. */
function band(ctx: C2D, cx: number, cy: number, r0: number, r1: number, c: RGB, lw = LW): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r1, 0, Math.PI * 2);
  ctx.arc(cx, cy, r0, 0, Math.PI * 2, true);
  ctx.fillStyle = metal(ctx, c, cx - r1, cy - r1, cx + r1 * 0.6, cy + r1);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.arc(cx, cy, r1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r0, 0, Math.PI * 2);
  ctx.stroke();
  // A lit upper rim.
  ctx.strokeStyle = 'rgba(255,255,255,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r1 - 3, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
}

/** A small diamond glyph (the rings' runes: never letters, the rig is mirrored). */
function glyph(ctx: C2D, x: number, y: number, s: number, a: number, c: RGB): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.6, 0);
  ctx.lineTo(0, s);
  ctx.lineTo(-s * 0.6, 0);
  ctx.closePath();
  ctx.fillStyle = rgba(c, 0.95);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-s * 0.15, -s * 0.5, s * 0.3, s);
  ctx.restore();
}

/** The core's heart-shaped shell outline (from the hull texture's middle column cx and the socket's height sy). */
const SHELL: [number, number][] = [[0, 6], [52, 20], [88, 62], [92, 112], [66, 160], [26, 196], [0, 204], [-26, 196], [-66, 160], [-92, 112],
  [-88, 62], [-52, 20]];

/** Traces the shell, scaled by k round the socket. */
function shellPath(ctx: C2D, cx: number, sy: number, k: number): void {
  ctx.beginPath();
  SHELL.forEach(([x, y], i) => {
    const px = cx + x * k;
    const py = sy + (y - sy) * k;
    if (i) ctx.lineTo(px, py);
    else ctx.moveTo(px, py);
  });
  ctx.closePath();
}

/** The core's outline in profile (facing +x, from the eye's middle), shared with the rig. */
export const WV_HULL_S: readonly [number, number][] = [[-8, -84], [30, -76], [56, -50], [68, -14], [68, 26], [54, 64], [30, 96], [6, 114],
  [-20, 104], [-46, 78], [-66, 40], [-72, -4], [-64, -46], [-40, -74]];
/** The near legs' hips in profile (from the eye's middle). */
export const WV_HIPS_S: readonly [number, number][] = [[-38, 74], [-12, 96], [18, 96]];

/** Traces a closed polygon. */
function tracePts(ctx: C2D, pts: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

/** An elliptical band's arc (outer from a0 to a1, inner back): a ring seen nearly edge-on. */
function ringArc(cx: number, cy: number, rxo: number, ryo: number, rxi: number, ryi: number, a0: number, a1: number): [number, number][] {
  const pts: [number, number][] = [];
  const N = 24;
  for (let i = 0; i <= N; i++) {
    const a = a0 + ((a1 - a0) * i) / N;
    pts.push([cx + Math.cos(a) * rxo, cy + Math.sin(a) * ryo]);
  }
  for (let i = N; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / N;
    pts.push([cx + Math.cos(a) * rxi, cy + Math.sin(a) * ryi]);
  }
  return pts;
}

const lerpN = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A thread spool: a short steel drum wound with glowing thread, leaning `r`. */
function spool(ctx: C2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(r);
  rr(ctx, -13, -9, 26, 18, 4);
  fillLine(ctx, rgba(DEEP), INK, 2.5);
  for (let k = 0; k < 5; k++) {
    ctx.fillStyle = k % 2 ? 'rgba(255,170,240,0.95)' : 'rgba(170,250,255,0.95)';
    ctx.fillRect(-10 + k * 4.4, -7, 3, 14);
  }
  for (const sx of [-16, 11]) {
    rr(ctx, sx, -12, 5, 24, 2);
    fillLine(ctx, metal(ctx, STEEL, sx, -12, sx + 5, 12), INK, 2);
  }
  ctx.restore();
}

export function weaverParts() {
  const { out, add } = partList('bwe');

  // The great loom ring: a heavy band with reed teeth on its rim, glowing nodes and runes, segment seams.
  add('ringA', 300, 300, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    // Reed teeth outside the band.
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
      ctx.rotate(a);
      rr(ctx, -4, -3.5, 10, 7, 2);
      fillLine(ctx, rgba(shade(STEEL, -0.1)), INK, 2);
      ctx.restore();
    }
    band(ctx, cx, cy, 120, 138, LILAC);
    // A thin inner track.
    ctx.beginPath();
    ctx.arc(cx, cy, 129, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(PLUM, 0.9);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = rgba(WV_PURPLE, 0.6);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Segment seams and runes.
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120);
      ctx.lineTo(cx + Math.cos(a) * 138, cy + Math.sin(a) * 138);
      ctx.stroke();
      const g = a + Math.PI / 12;
      glyph(ctx, cx + Math.cos(g) * 129, cy + Math.sin(g) * 129, 4.5, g, k % 2 ? WV_PINK : WV_PURPLE);
    }
    // Six glowing nodes (clamps holding a lens).
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const x = cx + Math.cos(a) * 129;
      const y = cy + Math.sin(a) * 129;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      rr(ctx, -13, -15, 26, 30, 6);
      fillLine(ctx, metal(ctx, STEEL, -13, -15, 13, 15, 1.1), INK, 3);
      ctx.restore();
      glow(ctx, x, y, 16, WV_CYAN, 0.7);
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, x - 2, y - 2, 0, 8, [[0, [255, 255, 255]], [0.5, shade(WV_CYAN, 0.4)], [1, WV_CYAN]]), INK, 2.5);
    }
  });

  // The inner gimbal ring: thinner, purple, pink runes all round, two pins.
  add('ringB', 200, 200, 0.5, 0.5, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    band(ctx, cx, cy, 80, 92, shade(WV_PURPLE, -0.35), 3.5);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      if (k % 6 === 0) continue;
      glyph(ctx, cx + Math.cos(a) * 86, cy + Math.sin(a) * 86, 3.6, a, k % 2 ? WV_PINK : shade(WV_PINK, 0.4));
    }
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const x = cx + Math.cos(a) * 86;
      const y = cy + Math.sin(a) * 86;
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, x - 3, y - 3, 0, 10, [[0, shade(STEEL, 0.6)], [1, DARK]]), INK, 3);
      rivet(ctx, x, y, 3.5, STEEL);
    }
  });

  // The core housing: a heart-shaped shell of plates round the eye socket, conduits glowing pink.
  add('hull', 200, 210, 0.5, 0.43, (ctx, w) => {
    const cx = w / 2;
    const sy = 90;
    const shell: [number, number][] = [[cx, 6], [cx + 52, 20], [cx + 88, 62], [cx + 92, 112], [cx + 66, 160], [cx + 26, 196], [cx, 204],
      [cx - 26, 196], [cx - 66, 160], [cx - 92, 112], [cx - 88, 62], [cx - 52, 20]];
    const trace = (pts: [number, number][], k = 1) => {
      ctx.beginPath();
      pts.forEach(([x, y], i) => {
        const px = cx + (x - cx) * k;
        const py = sy + (y - sy) * k;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      });
      ctx.closePath();
    };
    trace(shell);
    fillLine(ctx, metal(ctx, VIOLET, cx - 92, 6, cx + 60, 204), INK, LW);
    // Inner armour plate, lighter violet, with a lit top and a dark belly.
    trace(shell, 0.86);
    fillLine(ctx, metal(ctx, LILAC, cx - 80, 10, cx + 50, 196), INK, 3);
    ctx.save();
    trace(shell, 0.86);
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, 10, 0, 200, [[0, [255, 255, 255], 0.25], [0.3, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [20, 0, 40], 0.45]]);
    ctx.fillRect(0, 0, w, 210);
    // Star speckles in the plate (a cosmic finish).
    for (let k = 0; k < 26; k++) {
      const x = cx - 80 + ((k * 53) % 160);
      const y = 20 + ((k * 37) % 170);
      ctx.fillStyle = `rgba(255,220,255,${0.15 + (k % 4) * 0.08})`;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
    // Petal seams from the socket outwards.
    for (const [x, y] of [[cx - 60, 24], [cx + 60, 24], [cx - 88, 120], [cx + 88, 120], [cx - 30, 192], [cx + 30, 192]] as const) {
      const a = Math.atan2(y - sy, x - cx);
      seam(ctx, cx + Math.cos(a) * 60, sy + Math.sin(a) * 60, x, y);
    }
    // Pink conduits running round the socket and down to the chin.
    for (const s of [-1, 1]) {
      conduit(ctx, [[cx + s * 30, sy + 56], [cx + s * 46, sy + 76], [cx + s * 46, sy + 92], [cx + s * 20, 182]], WV_PINK, 3.5);
      conduit(ctx, [[cx + s * 58, sy - 22], [cx + s * 74, sy - 4], [cx + s * 78, sy + 28]], WV_PINK, 3);
    }
    // Side vents.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        rr(ctx, cx + s * 72 - 7, 128 + k * 11, 14, 6, 3);
        fillLine(ctx, rgba(DEEP), INK, 2);
      }
    }
    // The socket: a steel collar with eight clamps, a dark bowl.
    ctx.beginPath();
    ctx.arc(cx, sy, 58, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, cx - 58, sy - 58, cx + 58, sy + 58, 1.1), INK, LW);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 56, sy + Math.sin(a) * 56);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-5, -9);
      ctx.lineTo(8, -6);
      ctx.lineTo(8, 6);
      ctx.lineTo(-5, 9);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(WV_PURPLE, -0.2), -5, -9, 8, 9), INK, 2.5);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, sy, 48, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, sy, 10, 50, [[0, hex('#05030c')], [0.8, hex('#1b1030')], [1, hex('#3a2458')]]), INK, 3);
    // Leg sockets low on each side and the chin collar.
    for (const s of [-1, 1]) {
      for (const [dx, dy] of [[70, 150], [52, 172], [34, 188]] as const) {
        ctx.beginPath();
        ctx.arc(cx + s * dx, dy, 7, 0, Math.PI * 2);
        fillLine(ctx, radial(ctx, cx + s * dx - 2, dy - 2, 0, 8, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
      }
    }
    rr(ctx, cx - 18, 188, 36, 18, 6);
    fillLine(ctx, metal(ctx, STEEL, cx - 18, 188, cx + 18, 206), INK, 3);
    rivets(ctx, cx - 10, 197, cx + 10, 197, 2, 2.5);
    rivets(ctx, cx - 40, 30, cx + 40, 30, 3, 3);
  });

  // The eye: a pale lens (tinted in the rig) with radial striations.
  add('eye', 96, 96, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 42, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 8, h / 2 - 8, 0, 44, [[0, [255, 255, 255]], [0.5, [228, 228, 236]], [0.85, [170, 170, 190]], [1, [120, 120, 140]]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,60,90,0.55)';
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * 18, h / 2 + Math.sin(a) * 18);
      ctx.lineTo(c + Math.cos(a) * (34 + (k % 3) * 3), h / 2 + Math.sin(a) * (34 + (k % 3) * 3));
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 30, 0, Math.PI * 2);
    ctx.stroke();
  });

  // The galaxy pupil: a dark disc with a spiral of stars (turns slowly; opens and narrows).
  add('pupil', 56, 56, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 20, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c, h / 2, 0, 21, [[0, hex('#1a0630')], [0.7, hex('#07020e')], [1, hex('#020106')]]);
    ctx.fill();
    for (let arm = 0; arm < 2; arm++) {
      for (let k = 0; k < 11; k++) {
        const t = k / 11;
        const a = arm * Math.PI + t * 4.2;
        const r = 3 + t * 15;
        ctx.fillStyle = `rgba(${k % 3 ? '255,190,250' : '170,250,255'},${0.95 - t * 0.5})`;
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 1.8 - t * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    glow(ctx, c, h / 2, 7, [255, 255, 255], 0.9);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(c - 7, h / 2 - 8, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // An eyelid shutter: the upper half of the socket, its lip bowed and glowing (the rig flips it for the lower).
  add('lid', 104, 56, 0.5, 0, (ctx, w) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, 50, 48, Math.PI, 0);
    ctx.quadraticCurveTo(c, 62, c - 48, 50);
    ctx.closePath();
    fillLine(ctx, metal(ctx, VIOLET, 0, 0, w, 56), INK, 3);
    // Shutter blade seams.
    for (const dx of [-24, 0, 24]) seam(ctx, c + dx * 0.4, 6, c + dx, 50);
    ctx.strokeStyle = rgba(WV_PINK, 0.95);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(c - 40, 50);
    ctx.quadraticCurveTo(c, 60, c + 40, 50);
    ctx.stroke();
  });

  // The crown: three prongs round a gem socket.
  add('crown', 130, 96, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 22, h - 8);
      ctx.quadraticCurveTo(cx + s * 56, h - 30, cx + s * 60, 14);
      ctx.lineTo(cx + s * 44, 44);
      ctx.quadraticCurveTo(cx + s * 36, h - 30, cx + s * 10, h - 18);
      ctx.closePath();
      fillLine(ctx, metal(ctx, VIOLET, cx + s * 10, 14, cx + s * 60, h), INK, 3.5);
      ctx.beginPath();
      ctx.arc(cx + s * 58, 16, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 57, 15, 0, 7, [[0, [255, 255, 255]], [1, WV_CYAN]]), INK, 2.5);
    }
    // Middle spire and its base.
    ctx.beginPath();
    ctx.moveTo(cx, 2);
    ctx.lineTo(cx + 12, 40);
    ctx.lineTo(cx + 30, h - 10);
    ctx.lineTo(cx - 30, h - 10);
    ctx.lineTo(cx - 12, 40);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, cx - 30, 2, cx + 30, h, 1.1), INK, 3.5);
    rr(ctx, cx - 40, h - 22, 80, 20, 7);
    fillLine(ctx, metal(ctx, PLUM, cx - 40, h - 22, cx + 40, h), INK, 3.5);
    rivets(ctx, cx - 28, h - 12, cx + 28, h - 12, 4, 2.6);
    // The gem's setting.
    ctx.beginPath();
    ctx.arc(cx, 52, 15, 0, Math.PI * 2);
    fillLine(ctx, rgba(DEEP), INK, 3);
  });

  // The crown's gem: a pale faceted diamond (tinted pink in the rig).
  add('gem', 36, 50, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c, 2);
    ctx.lineTo(w - 3, h * 0.42);
    ctx.lineTo(c, h - 2);
    ctx.lineTo(3, h * 0.42);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, 0, w, h, [[0, [255, 255, 255]], [0.5, [225, 215, 235]], [1, [140, 130, 160]]]), INK, 2.5);
    ctx.strokeStyle = 'rgba(80,60,100,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(3, h * 0.42);
    ctx.lineTo(c, h * 0.3);
    ctx.lineTo(w - 3, h * 0.42);
    ctx.moveTo(c, h * 0.3);
    ctx.lineTo(c, h - 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fillRect(c - 6, h * 0.18, 3, 8);
  });

  // The loom needle that hangs from its chin: a ringed shaft, an eye near the top, a glowing tip.
  add('needle', 40, 100, 0.5, 0.06, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 9, 6);
    ctx.lineTo(c + 9, 6);
    ctx.lineTo(c + 5, h - 22);
    ctx.lineTo(c, h - 3);
    ctx.lineTo(c - 5, h - 22);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, c - 9, 0, c + 9, 0, [[0, hex('#f4ecff')], [0.4, hex('#b9a8d8')], [1, hex('#4b3a6e')]]), INK, 3);
    // The needle's eye, threaded with light.
    ellipse(ctx, c, 26, 3.5, 8);
    fillLine(ctx, rgba(DEEP), INK, 2);
    ctx.fillStyle = rgba(WV_CYAN, 0.9);
    ctx.fillRect(c - 1, 19, 2, 14);
    for (const y of [42, 58]) {
      rr(ctx, c - 11, y, 22, 7, 3);
      fillLine(ctx, metal(ctx, VIOLET, c - 11, y, c + 11, y + 7), INK, 2.5);
    }
    rr(ctx, c - 13, 0, 26, 14, 5);
    fillLine(ctx, metal(ctx, STEEL, c - 13, 0, c + 13, 14), INK, 3);
    glow(ctx, c, h - 10, 12, WV_CYAN, 0.8);
  });

  // A shuttle (the loom's thread carrier): a pointed boat with a bobbin of glowing thread in its middle.
  add('spindle', 50, 104, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const hull = () => {
      ctx.beginPath();
      ctx.moveTo(c, 2);
      ctx.quadraticCurveTo(w - 2, h * 0.3, w - 6, h / 2);
      ctx.quadraticCurveTo(w - 2, h * 0.7, c, h - 2);
      ctx.quadraticCurveTo(2, h * 0.7, 6, h / 2);
      ctx.quadraticCurveTo(2, h * 0.3, c, 2);
      ctx.closePath();
    };
    hull();
    fillLine(ctx, metal(ctx, VIOLET, 0, 0, w, h * 0.7), INK, 3.5);
    // The bobbin window and its windings.
    rr(ctx, c - 15, h / 2 - 22, 30, 44, 7);
    fillLine(ctx, rgba(DEEP), INK, 2.5);
    ctx.save();
    rr(ctx, c - 13, h / 2 - 20, 26, 40, 6);
    ctx.clip();
    for (let k = 0; k < 9; k++) {
      const y = h / 2 - 18 + k * 4.5;
      ctx.strokeStyle = k % 2 ? 'rgba(255,170,240,0.95)' : 'rgba(180,250,255,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c - 13, y + 1.5);
      ctx.quadraticCurveTo(c, y - 1, c + 13, y + 1.5);
      ctx.stroke();
    }
    ctx.restore();
    // End caps and pointed tips.
    for (const y of [h / 2 - 28, h / 2 + 22]) {
      rr(ctx, c - 13, y, 26, 7, 3);
      fillLine(ctx, metal(ctx, STEEL, c - 13, y, c + 13, y + 7), INK, 2.5);
    }
    for (const y of [9, h - 9]) {
      ctx.beginPath();
      ctx.arc(c, y, 4.5, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, c - 1, y - 1, 0, 5, [[0, [255, 255, 255]], [1, WV_CYAN]]), INK, 2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c - 10, 18);
    ctx.quadraticCurveTo(c - 15, h * 0.3, c - 16, h / 2 - 26);
    ctx.stroke();
  });

  // Upper leg: a slim armoured bone with joint balls at both ends; down from its hip. A darker copy ('d') for the
  // far legs seen in profile.
  for (const [sfx, k] of [['', 0], ['d', -0.32]] as const) {
    add(`leg1${sfx}`, 28, WV_LEG.upper + 22, 0.5, 11 / (WV_LEG.upper + 22), (ctx, w) => {
      const L = WV_LEG.upper;
      const c = w / 2;
      ctx.beginPath();
      ctx.moveTo(c - 9, 11);
      ctx.lineTo(c + 9, 11);
      ctx.lineTo(c + 6, L + 11);
      ctx.lineTo(c - 6, L + 11);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(VIOLET, k), c - 9, 0, c + 9, L), INK, 3);
      ctx.strokeStyle = rgba(shade(WV_PINK, k), 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c - 2, 20);
      ctx.lineTo(c - 1, L);
      ctx.stroke();
      for (const y of [11, L + 11]) {
        ctx.beginPath();
        ctx.arc(c, y, 8, 0, Math.PI * 2);
        fillLine(ctx, radial(ctx, c - 2, y - 2, 0, 9, [[0, shade(STEEL, 0.55 + k)], [1, DARK]]), INK, 2.5);
      }
    });
    // Lower leg: tapering to a needle point with a small hook.
    add(`leg2${sfx}`, 26, WV_LEG.lower + 18, 0.5, 9 / (WV_LEG.lower + 18), (ctx, w) => {
      const L = WV_LEG.lower;
      const c = w / 2;
      ctx.beginPath();
      ctx.moveTo(c - 7, 9);
      ctx.lineTo(c + 7, 9);
      ctx.lineTo(c + 2, L + 2);
      ctx.lineTo(c, L + 14);
      ctx.lineTo(c - 2, L + 2);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, c - 7, 0, c + 7, 0, [[0, shade(hex('#e9defc'), k)], [0.45, shade(hex('#9c86c4'), k)], [1, shade(hex('#3b2a5e'), k)]]), INK, 2.5);
      rr(ctx, c - 8, 24, 16, 8, 3);
      fillLine(ctx, metal(ctx, shade(PLUM, k), c - 8, 24, c + 8, 32), INK, 2);
      ctx.beginPath();
      ctx.arc(c, 9, 6.5, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, c - 2, 7, 0, 7, [[0, shade(STEEL, 0.55 + k)], [1, DARK]]), INK, 2.5);
    });
  }

  // --- The back: the loom's machinery behind the eye. The same heart-shaped shell from behind, its plates darker and
  // ribbed, a warp-beam housing where the eye is in front (the reel turns in it), thread spools feeding it through
  // pink conduits, exhaust vents glowing with the galaxy light inside.
  add('hullB', 200, 210, 0.5, 0.43, (ctx, w) => {
    const cx = w / 2;
    const sy = 90;
    shellPath(ctx, cx, sy, 1);
    fillLine(ctx, metal(ctx, VIOLET, cx - 92, 6, cx + 60, 204), INK, LW);
    shellPath(ctx, cx, sy, 0.86);
    fillLine(ctx, metal(ctx, shade(LILAC, -0.38), cx - 80, 10, cx + 50, 196), INK, 3);
    ctx.save();
    shellPath(ctx, cx, sy, 0.86);
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, 10, 0, 200, [[0, [255, 255, 255], 0.2], [0.3, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [20, 0, 40], 0.5]]);
    ctx.fillRect(0, 0, w, 210);
    // Ribs from the housing out to the rim.
    for (const a of [-2.1, -1.04, 0.35, 1.2, 1.94, 2.8]) {
      ctx.save();
      ctx.translate(cx, sy);
      ctx.rotate(a);
      rr(ctx, 54, -5, 52, 10, 4);
      fillLine(ctx, metal(ctx, STEEL, 54, -5, 106, 5), INK, 2.5);
      ctx.restore();
    }
    ctx.restore();
    // Thread spools on the shoulders and hips, feeding the beam.
    for (const [x, y] of [[-58, 34], [58, 34], [-50, 150], [50, 150]] as const) {
      const px = cx + x;
      conduit(ctx, [[px, y], [lerpN(px, cx, 0.45), lerpN(y, sy, 0.6)], [lerpN(px, cx, 0.62), lerpN(y, sy, 0.62)]], WV_PINK, 3);
      spool(ctx, px, y, x < 0 ? -0.5 : 0.5);
    }
    // Exhaust vents by the crown and under the housing, lit purple from inside.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const vx = cx + s * (22 + k * 11);
        rr(ctx, vx - 4, 20 + k * 4, 8, 18, 3);
        fillLine(ctx, rgba(DEEP), INK, 2);
        ctx.fillStyle = rgba(WV_PURPLE, 0.85);
        ctx.fillRect(vx - 1.5, 24 + k * 4, 3, 10);
      }
    }
    for (let k = 0; k < 4; k++) {
      rr(ctx, cx - 26, 156 + k * 8, 52 - k * 8 + 0, 5, 2.5);
      fillLine(ctx, rgba(DEEP), INK, 1.8);
      ctx.fillStyle = rgba(WV_PURPLE, 0.7);
      ctx.fillRect(cx - 20, 157.5 + k * 8, 40 - k * 8, 1.6);
    }
    // The beam housing: a steel collar (as round the eye in front), a dark drum the reel turns in.
    ctx.beginPath();
    ctx.arc(cx, sy, 58, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, STEEL, cx - 58, sy - 58, cx + 58, sy + 58, 1.1), INK, LW);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 56, sy + Math.sin(a) * 56);
      ctx.rotate(a);
      rr(ctx, -6, -7, 12, 14, 3);
      fillLine(ctx, metal(ctx, shade(WV_PURPLE, -0.3), -6, -7, 6, 7), INK, 2.5);
      rivet(ctx, 0, 0, 2.2, STEEL);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(cx, sy, 48, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, cx, sy, 6, 50, [[0, hex('#3a1460')], [0.7, hex('#160a28')], [1, hex('#2a1a44')]]), INK, 3);
    glow(ctx, cx, sy, 40, WV_PURPLE, 0.55);
    // Leg sockets (where the legs hang, as in front) and the chin collar.
    for (const s of [-1, 1]) {
      for (const [dx, dy] of [[70, 150], [52, 172], [34, 188]] as const) {
        ctx.beginPath();
        ctx.arc(cx + s * dx, dy, 7, 0, Math.PI * 2);
        fillLine(ctx, radial(ctx, cx + s * dx - 2, dy - 2, 0, 8, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
      }
    }
    rr(ctx, cx - 18, 188, 36, 18, 6);
    fillLine(ctx, metal(ctx, STEEL, cx - 18, 188, cx + 18, 206), INK, 3);
    rivets(ctx, cx - 10, 197, cx + 10, 197, 2, 2.5);
    rivets(ctx, cx - 56, 112, cx - 56, 128, 2, 2.6);
    rivets(ctx, cx + 56, 112, cx + 56, 128, 2, 2.6);
  });

  // The warp beam's reel (it turns in its housing): a notched steel rim, glowing thread wound on it, six spokes.
  add('reel', 100, 100, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const cy = h / 2;
    ctx.beginPath();
    ctx.arc(c, cy, 45, 0, Math.PI * 2);
    ctx.arc(c, cy, 37, 0, Math.PI * 2, true);
    fillLine(ctx, metal(ctx, STEEL, c - 45, cy - 45, c + 45, cy + 45), INK, 3);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(c + Math.cos(a) * 41, cy + Math.sin(a) * 41);
      ctx.rotate(a);
      ctx.fillStyle = rgba(DEEP);
      ctx.fillRect(-2, -2.5, 4, 5);
      ctx.restore();
    }
    // The wound thread.
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.arc(c, cy, 35 - k * 2.6, 0, Math.PI * 2);
      ctx.strokeStyle = k % 2 ? 'rgba(255,170,240,0.95)' : 'rgba(170,250,255,0.95)';
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c, cy, 25, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    for (let k = 0; k < 6; k++) {
      ctx.save();
      ctx.translate(c, cy);
      ctx.rotate((k / 6) * Math.PI * 2);
      rr(ctx, 8, -4, 18, 8, 3);
      fillLine(ctx, metal(ctx, LILAC, 8, -4, 26, 4), INK, 2.2);
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(c, cy, 10, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 3, cy - 3, 0, 11, [[0, shade(STEEL, 0.6)], [1, DARK]]), INK, 2.5);
    rivet(ctx, c, cy, 3.5, WV_PURPLE);
  });

  // The crown from behind: its prongs, the spire's back with a fin, the base plate; the gem hidden in front.
  add('crownB', 130, 96, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 22, h - 8);
      ctx.quadraticCurveTo(cx + s * 56, h - 30, cx + s * 60, 14);
      ctx.lineTo(cx + s * 44, 44);
      ctx.quadraticCurveTo(cx + s * 36, h - 30, cx + s * 10, h - 18);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(VIOLET, -0.15), cx + s * 10, 14, cx + s * 60, h), INK, 3.5);
      ctx.beginPath();
      ctx.arc(cx + s * 58, 16, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 57, 15, 0, 7, [[0, [255, 255, 255]], [1, WV_CYAN]]), INK, 2.5);
    }
    ctx.beginPath();
    ctx.moveTo(cx, 2);
    ctx.lineTo(cx + 12, 40);
    ctx.lineTo(cx + 30, h - 10);
    ctx.lineTo(cx - 30, h - 10);
    ctx.lineTo(cx - 12, 40);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(STEEL, -0.2), cx - 30, 2, cx + 30, h, 1.1), INK, 3.5);
    // The spire's back fin and its conduit.
    ctx.beginPath();
    ctx.moveTo(cx, 10);
    ctx.lineTo(cx + 5, 30);
    ctx.lineTo(cx + 5, h - 24);
    ctx.lineTo(cx - 5, h - 24);
    ctx.lineTo(cx - 5, 30);
    ctx.closePath();
    fillLine(ctx, metal(ctx, PLUM, cx - 5, 10, cx + 5, h), INK, 2.5);
    conduit(ctx, [[cx, 34], [cx, h - 26]], WV_PINK, 2.2);
    rr(ctx, cx - 40, h - 22, 80, 20, 7);
    fillLine(ctx, metal(ctx, PLUM, cx - 40, h - 22, cx + 40, h), INK, 3.5);
    rivets(ctx, cx - 28, h - 12, cx + 28, h - 12, 4, 2.6);
  });

  // --- The profile (facing right): the core from the side. The shell's front bulges round the eye's socket (its
  // collar edge-on), its back carries the beam's housing with the reel's wound edge; conduits run front to back,
  // three leg sockets line its underside.
  add('hullS', 160, 210, 0.5, 0.43, (ctx, w) => {
    const cx = 80;
    const sy = 90;
    const P = (k: number, ox = 0, oy = 10): [number, number][] => WV_HULL_S.map(([x, y]) => [cx + ox + (x - ox) * k, sy + oy + (y - oy) * k]);
    tracePts(ctx, P(1));
    fillLine(ctx, metal(ctx, VIOLET, cx - 72, sy - 84, cx + 40, sy + 114), INK, LW);
    tracePts(ctx, P(0.86, -4));
    fillLine(ctx, metal(ctx, LILAC, cx - 66, sy - 72, cx + 40, sy + 100), INK, 3);
    ctx.save();
    tracePts(ctx, P(0.86, -4));
    ctx.clip();
    ctx.fillStyle = lgrad(ctx, 0, sy - 80, 0, sy + 110, [[0, [255, 255, 255], 0.25], [0.3, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [20, 0, 40], 0.45]]);
    ctx.fillRect(0, 0, w, 210);
    for (let k = 0; k < 18; k++) {
      ctx.fillStyle = `rgba(255,220,255,${0.15 + (k % 4) * 0.08})`;
      ctx.fillRect(cx - 50 + ((k * 41) % 100), sy - 70 + ((k * 37) % 170), 2, 2);
    }
    // Violet armour over its back, plates and rivets, the pink conduit curving round the eye's collar.
    tracePts(ctx, [[cx - 40, sy - 74], [cx - 64, sy - 46], [cx - 72, sy - 4], [cx - 66, sy + 40], [cx - 46, sy + 78], [cx - 26, sy + 52], [cx - 20, sy - 10], [cx - 24, sy - 60]]);
    fillLine(ctx, metal(ctx, VIOLET, cx - 72, sy - 74, cx - 20, sy + 78), INK, 3);
    seam(ctx, cx - 62, sy - 20, cx - 22, sy - 26);
    seam(ctx, cx - 60, sy + 34, cx - 26, sy + 22);
    rivets(ctx, cx - 30, sy - 50, cx - 24, sy + 40, 5, 2.4);
    conduit(ctx, [[cx + 30, sy - 70], [cx + 38, sy - 46], [cx + 30, sy - 10], [cx + 32, sy + 30], [cx + 20, sy + 82]], WV_PINK, 3);
    // The beam housing at its back: a raised steel drum, the reel's wound edge showing in a slot.
    rr(ctx, cx - 76, sy - 46, 30, 92, 10);
    fillLine(ctx, metal(ctx, STEEL, cx - 76, sy - 46, cx - 46, sy + 46), INK, 3);
    ctx.restore();
    rr(ctx, cx - 70, sy - 34, 12, 68, 4);
    fillLine(ctx, rgba(DEEP), INK, 2);
    for (let k = 0; k < 11; k++) {
      ctx.fillStyle = k % 2 ? 'rgba(255,170,240,0.95)' : 'rgba(170,250,255,0.95)';
      ctx.fillRect(cx - 68, sy - 32 + k * 6, 8, 3.4);
    }
    rivets(ctx, cx - 52, sy - 38, cx - 52, sy + 38, 4, 2.4);
    // Petal seams, a conduit along the top and the belly, side vents.
    seam(ctx, cx - 10, sy - 74, cx + 8, sy - 40);
    seam(ctx, cx - 40, sy + 60, cx - 14, sy + 30);
    seam(ctx, cx + 20, sy + 40, cx + 40, sy + 80);
    conduit(ctx, [[cx - 44, sy - 58], [cx - 6, sy - 70], [cx + 34, sy - 56], [cx + 50, sy - 40]], WV_PINK, 3);
    conduit(ctx, [[cx - 44, sy + 58], [cx - 10, sy + 78], [cx + 24, sy + 82], [cx + 40, sy + 66]], WV_PINK, 3);
    for (let k = 0; k < 3; k++) {
      rr(ctx, cx - 26 + k * 2, sy - 12 + k * 12, 22, 6, 3);
      fillLine(ctx, rgba(DEEP), INK, 2);
    }
    // The eye's collar edge-on at its front: a steel band with its clamps, the socket's dark bowl in it.
    ellipse(ctx, cx + 54, sy, 17, 58);
    fillLine(ctx, metal(ctx, STEEL, cx + 37, sy - 58, cx + 71, sy + 58, 1.1), INK, LW);
    for (const a of [-1.2, -0.5, 0.2, 0.9]) {
      const x = cx + 54 + Math.cos(a) * 17;
      const y = sy + Math.sin(a) * 58;
      rr(ctx, x - 4, y - 7, 9, 14, 3);
      fillLine(ctx, metal(ctx, shade(WV_PURPLE, -0.2), x - 4, y - 7, x + 5, y + 7), INK, 2.2);
    }
    ellipse(ctx, cx + 56, sy, 12, 47);
    fillLine(ctx, radial(ctx, cx + 56, sy, 4, 48, [[0, hex('#05030c')], [0.8, hex('#1b1030')], [1, hex('#3a2458')]]), INK, 2.5);
    // Leg sockets along its underside and the chin collar.
    for (const [x, y] of WV_HIPS_S) {
      ctx.beginPath();
      ctx.arc(cx + x, sy + y, 7.5, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + x - 2, sy + y - 2, 0, 8, [[0, shade(STEEL, 0.5)], [1, DARK]]), INK, 2.5);
    }
    rr(ctx, cx - 10, sy + 98, 30, 18, 6);
    fillLine(ctx, metal(ctx, STEEL, cx - 10, sy + 98, cx + 20, sy + 116), INK, 3);
    rivet(ctx, cx + 5, sy + 107, 2.5, STEEL);
  });

  // The near rim of the eye's collar in profile (drawn over the lens's edge, for depth).
  add('collarS', 40, 130, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    const cy = h / 2;
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / 20;
      const x = c - 4 + Math.cos(a) * 17;
      const y = cy + Math.sin(a) * 58;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    for (let i = 20; i >= 0; i--) {
      const a = -Math.PI / 2 + (Math.PI * i) / 20;
      ctx.lineTo(c - 4 + Math.cos(a) * 11, cy + Math.sin(a) * 52);
    }
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, c - 4, cy - 58, c + 13, cy + 58, 1.1), INK, 3);
    for (const a of [-0.9, 0, 0.9]) rivet(ctx, c - 4 + Math.cos(a) * 14, cy + Math.sin(a) * 55, 2.2, STEEL);
  });

  // The crown in profile: the spire, the near prong sweeping up, the far one behind, the base band, the gem's socket.
  add('crownS', 100, 96, 0.5, 1, (ctx, w, h) => {
    const cx = w / 2;
    for (const [s, k] of [[-1, -0.3], [1, 0]] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + s * 14, h - 8);
      ctx.quadraticCurveTo(cx + s * 40, h - 30, cx + s * 38, 14);
      ctx.lineTo(cx + s * 28, 44);
      ctx.quadraticCurveTo(cx + s * 24, h - 30, cx + s * 4, h - 18);
      ctx.closePath();
      fillLine(ctx, metal(ctx, shade(VIOLET, k), cx + s * 4, 14, cx + s * 40, h), INK, 3.5);
      ctx.beginPath();
      ctx.arc(cx + s * 37, 16, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, cx + s * 36, 15, 0, 7, [[0, [255, 255, 255]], [1, shade(WV_CYAN, k)]]), INK, 2.5);
    }
    ctx.beginPath();
    ctx.moveTo(cx - 2, 2);
    ctx.lineTo(cx + 8, 40);
    ctx.lineTo(cx + 20, h - 10);
    ctx.lineTo(cx - 22, h - 10);
    ctx.lineTo(cx - 10, 40);
    ctx.closePath();
    fillLine(ctx, metal(ctx, STEEL, cx - 22, 2, cx + 20, h, 1.1), INK, 3.5);
    rr(ctx, cx - 28, h - 22, 56, 20, 7);
    fillLine(ctx, metal(ctx, PLUM, cx - 28, h - 22, cx + 28, h), INK, 3.5);
    rivets(ctx, cx - 18, h - 12, cx + 18, h - 12, 3, 2.6);
    ellipse(ctx, cx + 2, 52, 9, 15);
    fillLine(ctx, rgba(DEEP), INK, 3);
  });

  // The great ring nearly edge-on, in two halves: the far half (its inside face, darker: behind the core) and the
  // near half (in front of it). Its six clamps are separate ('node'), riding round it as it turns.
  for (const [key, a0, k] of [['ringSB', Math.PI / 2, -0.32], ['ringSF', -Math.PI / 2, 0]] as const) {
    add(key, 80, 300, 0.5, 0.5, (ctx, w, h) => {
      const cx = w / 2;
      const cy = h / 2;
      const a1 = a0 + Math.PI;
      // Reed teeth on its outer edge.
      for (let i = 1; i < 16; i++) {
        const a = a0 + ((a1 - a0) * i) / 16;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * 31, cy + Math.sin(a) * 141);
        ctx.rotate(Math.atan2(Math.sin(a) * 31, Math.cos(a) * 141));
        rr(ctx, -2, -3, 7, 6, 2);
        fillLine(ctx, rgba(shade(STEEL, -0.1 + k)), INK, 2);
        ctx.restore();
      }
      tracePts(ctx, ringArc(cx, cy, 30, 139, 19, 120, a0, a1));
      fillLine(ctx, lgrad(ctx, cx - 30, 0, cx + 30, 0, [[0, shade(LILAC, 0.3 + k)], [0.5, shade(LILAC, k)], [1, shade(LILAC, -0.4 + k)]]), INK, LW);
      // The inner track and the segment seams.
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = a0 + ((a1 - a0) * i) / 24;
        const x = cx + Math.cos(a) * 24.5;
        const y = cy + Math.sin(a) * 129.5;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.strokeStyle = rgba(PLUM, 0.9);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.strokeStyle = rgba(WV_PURPLE, 0.6);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 1; i < 6; i++) {
        const a = a0 + ((a1 - a0) * i) / 6;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 19, cy + Math.sin(a) * 120);
        ctx.lineTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 139);
        ctx.stroke();
        const g = a + (a1 - a0) / 12;
        glyph(ctx, cx + Math.cos(g) * 24.5, cy + Math.sin(g) * 129.5, 4, Math.PI / 2, i % 2 ? WV_PINK : WV_PURPLE);
      }
      if (k === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 2; i <= 12; i++) {
          const a = a0 + ((a1 - a0) * i) / 24;
          const x = cx + Math.cos(a) * 27;
          const y = cy + Math.sin(a) * 135;
          if (i > 2) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
    });
  }

  // One of the great ring's clamps (for the profile, where they ride round the edge-on ring).
  add('node', 34, 38, 0.5, 0.5, (ctx, w, h) => {
    const x = w / 2;
    const y = h / 2;
    rr(ctx, x - 13, y - 15, 26, 30, 6);
    fillLine(ctx, metal(ctx, STEEL, x - 13, y - 15, x + 13, y + 15, 1.1), INK, 3);
    glow(ctx, x, y, 16, WV_CYAN, 0.7);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, x - 2, y - 2, 0, 8, [[0, [255, 255, 255]], [0.5, shade(WV_CYAN, 0.4)], [1, WV_CYAN]]), INK, 2.5);
  });

  // A mote of light (white; tinted in the rig) and a four-point sparkle.
  add('mote', 40, 40, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, w / 2, [255, 255, 255], 0.75);
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
  add('star', 48, 48, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 12, [255, 255, 255], 0.8);
    ctx.fillStyle = 'rgba(255,255,255,1)';
    ctx.beginPath();
    ctx.moveTo(c, 0);
    ctx.quadraticCurveTo(c + 2, h / 2 - 2, w, h / 2);
    ctx.quadraticCurveTo(c + 2, h / 2 + 2, c, h);
    ctx.quadraticCurveTo(c - 2, h / 2 + 2, 0, h / 2);
    ctx.quadraticCurveTo(c - 2, h / 2 - 2, c, 0);
    ctx.fill();
  });
  // A charging orb (white; tinted pink in the rig): a hot core in a glowing shell with a thin ring.
  add('orb', 56, 56, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, c, [255, 255, 255], 0.7);
    ctx.beginPath();
    ctx.arc(c, h / 2, 12, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 3, h / 2 - 3, 0, 13, [[0, [255, 255, 255]], [0.6, [235, 235, 245], 0.95], [1, [200, 200, 220], 0.7]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 18, 0, Math.PI * 2);
    ctx.stroke();
  });
  add('glow', 128, 128, 0.5, 0.5, softGlow);
  return out;
}
