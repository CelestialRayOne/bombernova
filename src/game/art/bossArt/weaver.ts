// Warp Weaver (level 30): a floating cosmic loom. A heart-shaped armoured core with a great galaxy eye, inside two
// counter-rotating loom rings; four shuttles orbit it, threads of light woven between them; six thin needle legs
// hang under it, a loom needle from its chin, a gem crown on top.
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

  // Upper leg: a slim armoured bone with joint balls at both ends; down from its hip.
  add('leg1', 28, WV_LEG.upper + 22, 0.5, 11 / (WV_LEG.upper + 22), (ctx, w) => {
    const L = WV_LEG.upper;
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 9, 11);
    ctx.lineTo(c + 9, 11);
    ctx.lineTo(c + 6, L + 11);
    ctx.lineTo(c - 6, L + 11);
    ctx.closePath();
    fillLine(ctx, metal(ctx, VIOLET, c - 9, 0, c + 9, L), INK, 3);
    ctx.strokeStyle = rgba(WV_PINK, 0.9);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c - 2, 20);
    ctx.lineTo(c - 1, L);
    ctx.stroke();
    for (const y of [11, L + 11]) {
      ctx.beginPath();
      ctx.arc(c, y, 8, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, c - 2, y - 2, 0, 9, [[0, shade(STEEL, 0.55)], [1, DARK]]), INK, 2.5);
    }
  });

  // Lower leg: tapering to a needle point with a small hook.
  add('leg2', 26, WV_LEG.lower + 18, 0.5, 9 / (WV_LEG.lower + 18), (ctx, w) => {
    const L = WV_LEG.lower;
    const c = w / 2;
    ctx.beginPath();
    ctx.moveTo(c - 7, 9);
    ctx.lineTo(c + 7, 9);
    ctx.lineTo(c + 2, L + 2);
    ctx.lineTo(c, L + 14);
    ctx.lineTo(c - 2, L + 2);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, c - 7, 0, c + 7, 0, [[0, hex('#e9defc')], [0.45, hex('#9c86c4')], [1, hex('#3b2a5e')]]), INK, 2.5);
    rr(ctx, c - 8, 24, 16, 8, 3);
    fillLine(ctx, metal(ctx, PLUM, c - 8, 24, c + 8, 32), INK, 2);
    ctx.beginPath();
    ctx.arc(c, 9, 6.5, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 2, 7, 0, 7, [[0, shade(STEEL, 0.55)], [1, DARK]]), INK, 2.5);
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
