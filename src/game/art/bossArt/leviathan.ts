// Leviathan (level 60): a colossal armoured sea-beast machine. A battering-ram head with bull horns it scoops cadets
// up on, an armoured dome on its back that splits open when it is stunned (a glowing core inside), a tail fluke reared
// up behind, paddle fins, glowing portholes and gills, a thruster at its stern. Most parts are painted in rig
// coordinates (side view facing +x, the root at the waterline under its middle); moving parts round their pivots.
import {
  type C2D, DARK, DEEP, ellipse, fillLine, glow, hex, INK, lgrad, LW, metal, partList, radial, type RGB, rgba, rivet,
  rivets, rr, seam, shade, softGlow, STEEL,
} from './kit';
import { star } from '../paint';

const TEAL: RGB = hex('#16b8a8');
const BLUE: RGB = hex('#1f7bd1');
const GLOW: RGB = hex('#7fffe0');
const GOLD: RGB = hex('#ffe27a');
const NAVY: RGB = hex('#123a6e');
const BELLY: RGB = hex('#a9e9f0');

/** Geometry shared with the rig (side view, facing +x). */
export const LV = {
  /** The head's pivot (its neck) on the body; the jaw's hinge in the head. */
  neck: { x: 22, y: -142 },
  jaw: { x: 6, y: 34 },
  /** The eye in the head; the horns' roots in the head. */
  eye: { x: 40, y: -26 },
  horn: { x: 30, y: -58 },
  /** Horn tip in the horn's own space (for its glow and the sparks between the tips). */
  hornTip: { x: 118, y: -70 },
  /** The dome's two halves hinge at their outer ends; the core sits under them. */
  domeRear: { x: -112, y: -200 },
  domeFront: { x: 66, y: -204 },
  core: { x: -22, y: -214 },
  /** The tail's root, segment lengths; the fin's pivot; the thruster's nozzle. */
  tail: { x: -112, y: -176, l1: 62, l2: 56 },
  fin: { x: 30, y: -76 },
  jet: { x: -132, y: -84 },
  /** Front view: eyes, horn roots, fins, the dome. */
  eyesF: [{ x: -46, y: -196 }, { x: 46, y: -196 }] as readonly { x: number; y: number }[],
  hornF: { x: 76, y: -206 },
  finF: { x: 112, y: -92 },
  domeF: { y: -228 },
  coreF: { x: 0, y: -238 },
  jetsB: [{ x: -52, y: -86 }, { x: 52, y: -86 }] as readonly { x: number; y: number }[],
};

type Add = ReturnType<typeof partList>['add'];

/** A part painted in rig coordinates: the box (x0, y0)-(x1, y1), pivot at the rig's (0, 0). */
function at(add: Add, key: string, x0: number, y0: number, x1: number, y1: number, paint: (ctx: C2D) => void): void {
  const w = x1 - x0;
  const h = y1 - y0;
  add(key, w, h, -x0 / w, -y0 / h, (ctx) => {
    ctx.save();
    ctx.translate(-x0, -y0);
    paint(ctx);
    ctx.restore();
  });
}

/** Overlapping armour scales in rows, clipped to the current path. */
function scales(ctx: C2D, x0: number, y0: number, x1: number, y1: number, r: number, c: RGB): void {
  for (let row = 0, y = y0; y < y1 + r; y += r * 0.9, row++) {
    for (let x = x0 + (row % 2) * r; x < x1 + r; x += r * 2) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = rgba(shade(c, -0.55), 0.55);
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y - 2, r, 0.25 * Math.PI, 0.75 * Math.PI);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

function porthole(ctx: C2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r + 4, 0, Math.PI * 2);
  fillLine(ctx, metal(ctx, GOLD, x - r, y - r, x + r, y + r), INK, 3);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillLine(ctx, radial(ctx, x - r * 0.3, y - r * 0.3, 0, r, [[0, [240, 255, 250]], [0.5, GLOW], [1, shade(TEAL, -0.3)]]), INK, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.25, 0, Math.PI * 2);
  ctx.fill();
}

/** A serrated dorsal fin rising from (x, y), leaning back. */
function spine(ctx: C2D, x: number, y: number, h: number, lean: number, c: RGB): void {
  ctx.beginPath();
  ctx.moveTo(x - h * 0.42, y);
  ctx.quadraticCurveTo(x - h * 0.1, y - h * 0.5, x - lean, y - h);
  ctx.lineTo(x + h * 0.1 - lean * 0.6, y - h * 0.72);
  ctx.lineTo(x + h * 0.05 - lean * 0.4, y - h * 0.62);
  ctx.lineTo(x + h * 0.24 - lean * 0.3, y - h * 0.42);
  ctx.lineTo(x + h * 0.2 - lean * 0.2, y - h * 0.32);
  ctx.quadraticCurveTo(x + h * 0.3, y - h * 0.12, x + h * 0.4, y);
  ctx.closePath();
  fillLine(ctx, metal(ctx, c, x - h * 0.4, y - h, x + h * 0.4, y), INK, 3.5);
  ctx.strokeStyle = rgba(GOLD, 0.9);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - h * 0.2, y - 4);
  ctx.quadraticCurveTo(x - h * 0.06, y - h * 0.45, x - lean * 0.9, y - h * 0.9);
  ctx.stroke();
}

/** A bull horn along +x from its root: thick ridged base, a sweep forward and a hooked tip curling up. */
function horn(ctx: C2D, dark: boolean): void {
  const c = dark ? shade(BELLY, -0.45) : BELLY;
  ctx.beginPath();
  ctx.moveTo(-14, -18);
  ctx.bezierCurveTo(40, -34, 92, -24, 118, -70);
  ctx.bezierCurveTo(112, -38, 80, 4, 20, 16);
  ctx.lineTo(-12, 16);
  ctx.closePath();
  fillLine(ctx, lgrad(ctx, 0, -30, 0, 16, [[0, shade(c, 0.4)], [0.5, c], [1, shade(c, -0.45)]]), INK, LW);
  ctx.save();
  ctx.clip();
  // Growth ridges round the horn.
  for (let k = 0; k < 7; k++) {
    const x = 4 + k * 13;
    ctx.strokeStyle = rgba(shade(c, -0.5), 0.6);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, -40);
    ctx.quadraticCurveTo(x + 8, -6, x + 2, 20);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ellipse(ctx, 60, -20, 36, 4, -0.2);
  ctx.fill();
  ctx.restore();
  // A gold band and a steel tip cap.
  rr(ctx, -16, -22, 22, 40, 6);
  fillLine(ctx, metal(ctx, GOLD, -16, -22, 6, 18), INK, 3);
  rivets(ctx, -5, -12, -5, 10, 2, 2.4, STEEL);
  ctx.beginPath();
  ctx.moveTo(104, -50);
  ctx.quadraticCurveTo(112, -58, 118, -70);
  ctx.quadraticCurveTo(116, -52, 110, -42);
  ctx.closePath();
  fillLine(ctx, metal(ctx, STEEL, 100, -70, 118, -42, 1.3), INK, 2.5);
}

/** A horn's charge (white, tinted): its outline glowing. */
function hornGlow(ctx: C2D): void {
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,1)';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(-6, -18);
  ctx.bezierCurveTo(40, -34, 92, -24, 118, -70);
  ctx.bezierCurveTo(112, -38, 80, 4, 20, 16);
  ctx.lineTo(-6, 16);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.restore();
  glow(ctx, 118, -70, 26, [255, 255, 255], 0.9);
}

/** One half of the dome (front view): the left half, from the middle out; the rig mirrors it for the right. */
function domeHalfF(ctx: C2D, y: number): void {
  ctx.beginPath();
  ctx.moveTo(0, y - 74);
  ctx.quadraticCurveTo(-70, y - 72, -98, y + 6);
  ctx.lineTo(-6, y + 14);
  ctx.lineTo(0, y + 6);
  ctx.closePath();
  fillLine(ctx, metal(ctx, TEAL, -98, y - 74, 0, y + 14), INK, LW);
  ctx.save();
  ctx.clip();
  scales(ctx, -110, y - 70, 0, y + 14, 11, TEAL);
  ctx.fillStyle = lgrad(ctx, 0, y - 74, 0, y + 14, [[0, [255, 255, 255], 0.3], [0.4, [255, 255, 255], 0], [1, [0, 20, 50], 0.35]]);
  ctx.fillRect(-110, y - 80, 112, 100);
  ctx.restore();
  ctx.strokeStyle = rgba(GOLD);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-4, y - 66);
  ctx.quadraticCurveTo(-60, y - 62, -86, y + 2);
  ctx.stroke();
  rivets(ctx, -20, y - 50, -80, y - 4, 4, 2.6, GOLD);
}

export function leviathanParts() {
  const { out, add } = partList('blv');

  // ---- Side view -------------------------------------------------------------------------------------------
  // The tail: two armoured segments (along +x from their roots) and the fluke at its end.
  add('tail1', 96, 64, 18 / 96, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.translate(18, h / 2);
    ctx.beginPath();
    ctx.moveTo(-10, -26);
    ctx.lineTo(LV.tail.l1 + 8, -18);
    ctx.lineTo(LV.tail.l1 + 8, 18);
    ctx.lineTo(-10, 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, 0, -26, 0, 26), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -10, -26, LV.tail.l1 + 8, 26, 9, TEAL);
    ctx.restore();
    for (const x of [14, 38]) seam(ctx, x, -22, x, 22);
    ctx.fillStyle = rgba(BELLY);
    ctx.fillRect(-6, 14, LV.tail.l1 + 10, 6);
    ctx.restore();
  });
  add('tail2', 86, 52, 16 / 86, 0.5, (ctx, w, h) => {
    ctx.save();
    ctx.translate(16, h / 2);
    ctx.beginPath();
    ctx.moveTo(-8, -20);
    ctx.lineTo(LV.tail.l2 + 8, -13);
    ctx.lineTo(LV.tail.l2 + 8, 13);
    ctx.lineTo(-8, 20);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, 0, -20, 0, 20), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -8, -20, LV.tail.l2 + 8, 20, 8, TEAL);
    ctx.restore();
    seam(ctx, 26, -16, 26, 16);
    rr(ctx, LV.tail.l2 - 6, -15, 12, 30, 4);
    fillLine(ctx, metal(ctx, GOLD, 0, -15, 0, 15), INK, 2.5);
    ctx.restore();
  });
  // The fluke: a broad two-lobed fin (pivot at its root, spreading across its own x).
  add('fluke', 130, 70, 0.5, 0.78, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h * 0.78;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.bezierCurveTo(cx - 20, cy - 30, cx - 50, cy - 40, cx - 62, cy - 50);
    ctx.quadraticCurveTo(cx - 40, cy - 18, cx - 34, cy + 8);
    ctx.quadraticCurveTo(cx - 14, cy - 4, cx, cy + 12);
    ctx.quadraticCurveTo(cx + 14, cy - 4, cx + 34, cy + 8);
    ctx.quadraticCurveTo(cx + 40, cy - 18, cx + 62, cy - 50);
    ctx.bezierCurveTo(cx + 50, cy - 40, cx + 20, cy - 30, cx, cy);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, cy - 50, 0, cy + 12, [[0, shade(BLUE, 0.35)], [0.6, BLUE], [1, shade(BLUE, -0.4)]]), INK, LW);
    ctx.save();
    ctx.clip();
    for (let k = -4; k <= 4; k++) {
      if (!k) continue;
      ctx.strokeStyle = rgba(GLOW, 0.55);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + k * 4, cy + 4);
      ctx.quadraticCurveTo(cx + k * 9, cy - 18, cx + k * 14, cy - 44);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, cx - 9, cy - 9, cx + 9, cy + 9), INK, 3);
  });

  // The thruster at its stern.
  at(add, 'jet', -162, -112, -104, -56, (ctx) => {
    const { x, y } = LV.jet;
    rr(ctx, x - 6, y - 22, 34, 44, 10);
    fillLine(ctx, metal(ctx, DARK, x - 6, y - 22, x + 28, y + 22), INK, 3.5);
    ctx.beginPath();
    ctx.ellipse(x - 10, y, 12, 22, 0, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, x - 22, y - 22, x + 2, y + 22), INK, 3.5);
    ctx.beginPath();
    ctx.ellipse(x - 12, y, 7, 15, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, x - 12, y, 0, 15, [[0, [230, 255, 250]], [0.5, GLOW], [1, shade(TEAL, -0.4)]]), INK, 2);
    for (const yy of [-14, 0, 14]) rivet(ctx, x + 12, y + yy, 2.5, STEEL);
  });

  // The hull: an armoured whale body, scale plates, a pale ribbed belly, portholes and gills.
  at(add, 'body', -150, -244, 108, -26, (ctx) => {
    const hull = () => {
      ctx.beginPath();
      ctx.moveTo(-124, -196);
      ctx.bezierCurveTo(-90, -232, 20, -238, 70, -214);
      ctx.bezierCurveTo(96, -200, 104, -150, 100, -96);
      ctx.bezierCurveTo(96, -56, 40, -32, -40, -32);
      ctx.bezierCurveTo(-110, -32, -144, -70, -144, -130);
      ctx.bezierCurveTo(-144, -160, -138, -182, -124, -196);
      ctx.closePath();
    };
    hull();
    fillLine(ctx, metal(ctx, TEAL, -140, -236, -20, -32), INK, LW);
    ctx.save();
    hull();
    ctx.clip();
    scales(ctx, -150, -230, 110, -100, 14, TEAL);
    // Deep-blue armour band along its flank.
    ctx.beginPath();
    ctx.moveTo(-150, -118);
    ctx.bezierCurveTo(-60, -132, 40, -132, 110, -120);
    ctx.lineTo(110, -88);
    ctx.bezierCurveTo(40, -96, -60, -96, -150, -84);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -132, 0, -84, [[0, shade(BLUE, 0.3)], [0.5, BLUE], [1, shade(BLUE, -0.4)]]), INK, 3);
    // The pale belly, ribbed.
    ctx.beginPath();
    ctx.moveTo(-150, -84);
    ctx.bezierCurveTo(-60, -96, 40, -96, 110, -88);
    ctx.lineTo(110, -20);
    ctx.lineTo(-150, -20);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -96, 0, -30, [[0, shade(BELLY, 0.3)], [1, shade(BELLY, -0.35)]]), INK, 3);
    for (let x = -130; x < 100; x += 16) {
      ctx.strokeStyle = rgba(shade(BELLY, -0.5), 0.6);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, -86);
      ctx.quadraticCurveTo(x + 4, -60, x - 2, -30);
      ctx.stroke();
    }
    // Light from above, shadow below.
    ctx.fillStyle = lgrad(ctx, 0, -236, 0, -30, [[0, [255, 255, 255], 0.32], [0.3, [255, 255, 255], 0], [0.75, [0, 0, 0], 0], [1, [0, 20, 60], 0.4]]);
    ctx.fillRect(-150, -244, 260, 220);
    ctx.restore();
    hull();
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.stroke();
    // The core's socket under the dome.
    ctx.beginPath();
    ctx.ellipse(LV.core.x, LV.core.y + 6, 50, 24, 0, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, LV.core.x, LV.core.y + 6, 4, 50, [[0, hex('#06101c')], [1, hex('#1a2e48')]]), INK, 3);
    // Portholes along the flank and the gills behind the head.
    for (const x of [-96, -60, -24]) porthole(ctx, x, -110, 8);
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(-6 + k * 13, -176 + k * 2);
      ctx.quadraticCurveTo(-14 + k * 13, -150, -6 + k * 13, -126);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = rgba(GLOW, 0.95);
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    rivets(ctx, -130, -96, 90, -96, 12, 2.6, GOLD);
    seam(ctx, -110, -186, -110, -122);
    seam(ctx, 60, -200, 70, -130);
  });

  // Cracks across the hull (white, tinted by the rig): shown, glowing, while it is stunned.
  at(add, 'cracks', -150, -250, 110, -30, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,1)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const lines: [number, number][][] = [
      [[-22, -206], [-40, -186], [-34, -168], [-58, -146], [-50, -128]],
      [[-40, -186], [-70, -180], [-92, -160]],
      [[-22, -206], [4, -184], [-4, -162], [18, -140]],
      [[4, -184], [30, -190], [44, -170]],
      [[-58, -146], [-84, -138]],
    ];
    for (const l of lines) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      l.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
    ctx.restore();
  });

  // The core (white, tinted): a glowing reactor orb with rings.
  add('core', 120, 120, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    glow(ctx, c, h / 2, 58, [255, 255, 255], 0.75);
    ctx.beginPath();
    ctx.arc(c, h / 2, 24, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, c - 6, h / 2 - 6, 0, 24, [[0, [255, 255, 255]], [0.6, [235, 235, 235]], [1, [170, 170, 170]]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(c, h / 2, 38, 12, 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(c, h / 2, 38, 12, -0.6, 0, Math.PI * 2);
    ctx.stroke();
  });
  // The core itself, bared: a molten gold orb with energy swirling in it.
  add('coreOrb', 64, 64, 0.5, 0.5, (ctx, w, h) => {
    const c = w / 2;
    ctx.beginPath();
    ctx.arc(c, h / 2, 26, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, c - 8, h / 2 - 8, 0, 30, [[0, [255, 255, 250]], [0.35, shade(GOLD, 0.3)], [0.8, GOLD], [1, hex('#e88a1a')]]), INK, 3.5);
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, h / 2, 24, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2.5;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.ellipse(c, h / 2, 22, 7, k * 1.05, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(c - 9, h / 2 - 9, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  // The core's heart (painted, not tinted by the blush): a dark socket ring with a gold bezel.
  add('coreCase', 76, 46, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, 34, 18, 0, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 5;
    ctx.stroke();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      rivet(ctx, w / 2 + Math.cos(a) * 34, h / 2 + Math.sin(a) * 18, 2.4, STEEL);
    }
  });

  // The dome's halves: rear (hinged at its back end) and front (hinged at its front end), each with dorsal spines.
  at(add, 'domeRear', -6, -110, 106, 20, (ctx) => {
    // Painted from its hinge at (0, 0) towards +x (the middle of the back).
    ctx.beginPath();
    ctx.moveTo(-2, 4);
    ctx.bezierCurveTo(4, -34, 50, -50, 92, -50);
    ctx.lineTo(100, 8);
    ctx.lineTo(60, 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, 0.08), 0, -50, 100, 14), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -6, -50, 104, 14, 12, TEAL);
    ctx.fillStyle = lgrad(ctx, 0, -50, 0, 14, [[0, [255, 255, 255], 0.3], [0.5, [255, 255, 255], 0], [1, [0, 20, 60], 0.35]]);
    ctx.fillRect(-6, -54, 110, 70);
    ctx.restore();
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(8, -6);
    ctx.bezierCurveTo(14, -34, 54, -42, 92, -42);
    ctx.stroke();
    rivets(ctx, 20, -20, 90, -30, 4, 2.6, GOLD);
    spine(ctx, 40, -40, 48, 18, BLUE);
    spine(ctx, 80, -48, 58, 20, BLUE);
  });
  at(add, 'domeFront', -96, -110, 8, 20, (ctx) => {
    // Painted from its hinge at (0, 0) towards -x.
    ctx.beginPath();
    ctx.moveTo(2, 4);
    ctx.bezierCurveTo(-4, -30, -40, -46, -86, -46);
    ctx.lineTo(-90, 10);
    ctx.lineTo(-40, 14);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, 0.12), -90, -46, 0, 14), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -96, -46, 6, 14, 12, TEAL);
    ctx.fillStyle = lgrad(ctx, 0, -46, 0, 14, [[0, [255, 255, 255], 0.3], [0.5, [255, 255, 255], 0], [1, [0, 20, 60], 0.35]]);
    ctx.fillRect(-96, -50, 104, 70);
    ctx.restore();
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -4);
    ctx.bezierCurveTo(-10, -30, -40, -38, -84, -38);
    ctx.stroke();
    rivets(ctx, -16, -16, -80, -28, 4, 2.6, GOLD);
    spine(ctx, -40, -40, 50, 16, BLUE);
  });

  // The pectoral fin (pivot at its root): a paddle with glowing ribs.
  add('fin', 90, 60, 0.12, 0.3, (ctx, w, h) => {
    const x0 = w * 0.12;
    const y0 = h * 0.3;
    ctx.beginPath();
    ctx.moveTo(x0 - 6, y0 - 8);
    ctx.bezierCurveTo(x0 + 30, y0 - 12, x0 + 70, y0 + 6, x0 + 74, y0 + 30);
    ctx.bezierCurveTo(x0 + 50, y0 + 34, x0 + 20, y0 + 22, x0 - 6, y0 + 10);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, y0 - 12, 0, y0 + 34, [[0, shade(BLUE, 0.35)], [1, shade(BLUE, -0.35)]]), INK, 3.5);
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = rgba(GLOW, 0.7);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0 + 2, y0 + 1);
      ctx.quadraticCurveTo(x0 + 34, y0 + k * 6, x0 + 58 + k * 3, y0 + 14 + k * 5);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x0, y0, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, x0 - 8, y0 - 8, x0 + 8, y0 + 8), INK, 2.5);
  });

  // The head (pivot at its neck): a brow ridge, a big eye socket, the battering ram plate in front.
  at(add, 'head', -40, -100, 104, 52, (ctx) => {
    // Neck collar.
    ctx.beginPath();
    ctx.moveTo(-34, -60);
    ctx.lineTo(10, -76);
    ctx.lineTo(16, 40);
    ctx.lineTo(-30, 30);
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, -34, -76, 16, 40), INK, LW);
    for (const y of [-50, -20, 10]) seam(ctx, -26, y, 10, y - 6);
    // The skull.
    const skull = () => {
      ctx.beginPath();
      ctx.moveTo(-4, -74);
      ctx.bezierCurveTo(30, -92, 70, -84, 84, -62);
      ctx.lineTo(86, 30);
      ctx.bezierCurveTo(60, 44, 20, 42, -4, 34);
      ctx.closePath();
    };
    skull();
    fillLine(ctx, metal(ctx, TEAL, -4, -90, 60, 40), INK, LW);
    ctx.save();
    skull();
    ctx.clip();
    scales(ctx, -10, -90, 90, -20, 11, TEAL);
    ctx.fillStyle = lgrad(ctx, 0, -90, 0, 44, [[0, [255, 255, 255], 0.3], [0.35, [255, 255, 255], 0], [1, [0, 20, 60], 0.45]]);
    ctx.fillRect(-10, -96, 110, 150);
    // Jowl plate in deep blue.
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.quadraticCurveTo(40, -6, 90, 4);
    ctx.lineTo(90, 50);
    ctx.lineTo(-6, 50);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -6, 0, 44, [[0, shade(BLUE, 0.25)], [1, shade(BLUE, -0.45)]]), INK, 3);
    ctx.restore();
    skull();
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.stroke();
    // The eye socket and the brow ridge over it.
    ctx.beginPath();
    ctx.arc(LV.eye.x, LV.eye.y, 17, 0, Math.PI * 2);
    fillLine(ctx, radial(ctx, LV.eye.x, LV.eye.y, 2, 18, [[0, hex('#04070e')], [1, hex('#16243a')]]), INK, 3);
    ctx.beginPath();
    ctx.moveTo(LV.eye.x - 28, LV.eye.y - 16);
    ctx.quadraticCurveTo(LV.eye.x, LV.eye.y - 34, LV.eye.x + 32, LV.eye.y - 14);
    ctx.lineTo(LV.eye.x + 28, LV.eye.y - 6);
    ctx.quadraticCurveTo(LV.eye.x, LV.eye.y - 22, LV.eye.x - 24, LV.eye.y - 6);
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, LV.eye.x - 28, LV.eye.y - 34, LV.eye.x + 32, LV.eye.y - 6), INK, 3);
    // The battering ram: a thick slab, gold-rimmed, studded.
    rr(ctx, 74, -70, 26, 108, 8);
    fillLine(ctx, metal(ctx, hex('#5d6f8e'), 74, -70, 100, 38, 1.2), INK, LW);
    rr(ctx, 70, -74, 10, 116, 4);
    fillLine(ctx, metal(ctx, GOLD, 70, -74, 80, 42), INK, 3);
    for (const y of [-54, -26, 2, 26]) {
      ctx.beginPath();
      ctx.arc(92, y, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, 90, y - 2, 0, 7, [[0, shade(STEEL, 0.6)], [1, DARK]]), INK, 2.5);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(84, -62);
    ctx.lineTo(84, 30);
    ctx.stroke();
    // Gills on the cheek.
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(10 + k * 10, -6);
      ctx.quadraticCurveTo(6 + k * 10, 6, 10 + k * 10, 18);
      ctx.stroke();
      ctx.strokeStyle = rgba(GLOW, 0.9);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  // The jaw (pivot at its hinge in the head): a heavy underbite, a row of fangs.
  at(add, 'jaw', -14, -30, 96, 34, (ctx) => {
    for (let k = 0; k < 6; k++) {
      const x = 22 + k * 11;
      ctx.beginPath();
      ctx.moveTo(x - 5, 2);
      ctx.lineTo(x, -18 + (k % 2) * 6);
      ctx.lineTo(x + 5, 2);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, 0, -18, 0, 2, [[0, [255, 255, 245]], [1, [190, 200, 210]]]), INK, 2);
    }
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.lineTo(90, -2);
    ctx.quadraticCurveTo(94, 22, 70, 28);
    ctx.lineTo(0, 26);
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, -10, -4, 94, 28), INK, LW);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = rgba(BELLY, 0.7);
    ctx.fillRect(-10, 16, 110, 14);
    ctx.restore();
    rr(ctx, 70, -6, 22, 32, 6);
    fillLine(ctx, metal(ctx, GOLD, 70, -6, 92, 26), INK, 3);
    rivets(ctx, 10, 10, 60, 10, 4, 2.4, STEEL);
  });

  // The eye (white, tinted): an iris and a slit pupil.
  add('eye', 40, 40, 0.5, 0.5, (ctx, w, h) => {
    glow(ctx, w / 2, h / 2, 20, [255, 255, 255], 0.7);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 11, 0, Math.PI * 2);
    ctx.fillStyle = radial(ctx, w / 2 - 3, h / 2 - 3, 0, 11, [[0, [255, 255, 255]], [1, [190, 190, 190]]]);
    ctx.fill();
    ctx.fillStyle = 'rgba(10,10,20,0.95)';
    ellipse(ctx, w / 2 + 2, h / 2, 2.6, 8);
    ctx.fill();
  });

  // The horns (pivot at their roots), the far one darker, and their glow.
  add('horn', 150, 110, 18 / 150, 80 / 110, (ctx, w, h) => {
    ctx.save();
    ctx.translate(18, 80);
    horn(ctx, false);
    ctx.restore();
    void w;
    void h;
  });
  add('hornFar', 150, 110, 18 / 150, 80 / 110, (ctx) => {
    ctx.save();
    ctx.translate(18, 80);
    horn(ctx, true);
    ctx.restore();
  });
  add('hornGlow', 160, 120, 22 / 160, 86 / 120, (ctx) => {
    ctx.save();
    ctx.translate(22, 86);
    hornGlow(ctx);
    ctx.restore();
  });

  // Daze stars, a bubble, a soft glow and a foam fleck.
  add('star', 34, 34, 0.5, 0.5, (ctx, w, h) => {
    star(ctx, w / 2, h / 2, 6.5, 15);
    fillLine(ctx, radial(ctx, w / 2 - 3, h / 2 - 3, 0, 15, [[0, [255, 255, 230]], [0.5, GOLD], [1, shade(GOLD, -0.3)]]), INK, 2.5);
  });
  add('bubble', 20, 20, 0.5, 0.5, (ctx, w, h) => {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200,255,250,0.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,255,252,0.95)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(w / 2 - 2.5, h / 2 - 2.5, 2, 0, Math.PI * 2);
    ctx.fill();
  });
  add('glow', 128, 128, 0.5, 0.5, softGlow);

  // ---- Front view (charging down, towards us) ---------------------------------------------------------------
  // The tail fluke peeking up behind the dome.
  at(add, 'tailF', -70, -350, 70, -250, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-14, -250);
    ctx.lineTo(-10, -306);
    ctx.lineTo(10, -306);
    ctx.lineTo(14, -250);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -14, -306, 14, -250), INK, LW);
    ctx.beginPath();
    ctx.moveTo(0, -312);
    ctx.quadraticCurveTo(-30, -318, -64, -342);
    ctx.quadraticCurveTo(-50, -310, -30, -298);
    ctx.quadraticCurveTo(-12, -302, 0, -296);
    ctx.quadraticCurveTo(12, -302, 30, -298);
    ctx.quadraticCurveTo(50, -310, 64, -342);
    ctx.quadraticCurveTo(30, -318, 0, -312);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -342, 0, -296, [[0, shade(BLUE, 0.35)], [1, shade(BLUE, -0.4)]]), INK, 3.5);
    ctx.beginPath();
    ctx.arc(0, -306, 8, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, -8, -314, 8, -298), INK, 3);
  });
  // A dome half (the left; mirrored for the right), shared by the front and back views.
  at(add, 'domeF', -8, -92, 106, 26, (ctx) => {
    // Painted with its outer hinge at (0, 0); its middle edge at x = 98.
    ctx.save();
    ctx.translate(98, -6);
    domeHalfF(ctx, 0);
    ctx.restore();
  });
  // The body and head from the front: a broad armoured face, the ram plate, the brow, the jaw.
  at(add, 'headF', -132, -250, 132, -20, (ctx) => {
    // The body behind the head.
    ctx.beginPath();
    ctx.moveTo(-118, -200);
    ctx.bezierCurveTo(-130, -120, -110, -40, 0, -32);
    ctx.bezierCurveTo(110, -40, 130, -120, 118, -200);
    ctx.closePath();
    fillLine(ctx, metal(ctx, shade(TEAL, -0.1), -130, -200, 40, -32), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -130, -210, 130, -100, 13, TEAL);
    ctx.fillStyle = lgrad(ctx, 0, -110, 0, -32, [[0, shade(BLUE, 0.2), 0.9], [1, shade(BLUE, -0.4), 1]]);
    ctx.fillRect(-140, -110, 280, 90);
    ctx.restore();
    for (const s of [-1, 1]) porthole(ctx, s * 98, -118, 7);
    // The skull.
    const skull = () => {
      ctx.beginPath();
      ctx.moveTo(-80, -218);
      ctx.bezierCurveTo(-40, -244, 40, -244, 80, -218);
      ctx.bezierCurveTo(92, -160, 82, -90, 60, -64);
      ctx.lineTo(-60, -64);
      ctx.bezierCurveTo(-82, -90, -92, -160, -80, -218);
      ctx.closePath();
    };
    skull();
    fillLine(ctx, metal(ctx, TEAL, -90, -244, 40, -64), INK, LW);
    ctx.save();
    skull();
    ctx.clip();
    scales(ctx, -92, -244, 92, -170, 11, TEAL);
    ctx.fillStyle = lgrad(ctx, 0, -244, 0, -64, [[0, [255, 255, 255], 0.3], [0.35, [255, 255, 255], 0], [1, [0, 20, 60], 0.4]]);
    ctx.fillRect(-100, -250, 200, 190);
    ctx.restore();
    // Eye sockets and brows.
    for (const e of LV.eyesF) {
      const s = Math.sign(e.x);
      ctx.beginPath();
      ctx.arc(e.x, e.y, 16, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, e.x, e.y, 2, 17, [[0, hex('#04070e')], [1, hex('#16243a')]]), INK, 3);
      // A scowling brow: low over the inner corner, rising outwards.
      ctx.beginPath();
      ctx.moveTo(e.x - s * 28, e.y - 6);
      ctx.quadraticCurveTo(e.x, e.y - 20, e.x + s * 28, e.y - 32);
      ctx.lineTo(e.x + s * 26, e.y - 20);
      ctx.quadraticCurveTo(e.x, e.y - 10, e.x - s * 22, e.y + 2);
      ctx.closePath();
      fillLine(ctx, metal(ctx, NAVY, e.x - 26, e.y - 26, e.x + 26, e.y), INK, 3);
    }
    // The ram plate: broad, gold-rimmed, studded, scarred.
    ctx.beginPath();
    ctx.moveTo(-58, -168);
    ctx.lineTo(58, -168);
    ctx.lineTo(66, -100);
    ctx.lineTo(48, -76);
    ctx.lineTo(-48, -76);
    ctx.lineTo(-66, -100);
    ctx.closePath();
    fillLine(ctx, metal(ctx, hex('#5d6f8e'), -66, -168, 66, -76, 1.2), INK, LW);
    ctx.strokeStyle = rgba(GOLD);
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const [x, y] of [[-40, -150], [0, -154], [40, -150], [-48, -112], [48, -112], [-24, -90], [24, -90]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, x - 2, y - 2, 0, 7, [[0, shade(STEEL, 0.6)], [1, DARK]]), INK, 2.5);
    }
    // A gold crest in the middle of the ram: a rhombus round a sea-green gem.
    ctx.beginPath();
    ctx.moveTo(0, -150);
    ctx.lineTo(22, -122);
    ctx.lineTo(0, -94);
    ctx.lineTo(-22, -122);
    ctx.closePath();
    fillLine(ctx, metal(ctx, GOLD, -22, -150, 22, -94), INK, 3);
    ctx.beginPath();
    ctx.moveTo(0, -138);
    ctx.lineTo(10, -122);
    ctx.lineTo(0, -106);
    ctx.lineTo(-10, -122);
    ctx.closePath();
    fillLine(ctx, radial(ctx, -3, -126, 0, 14, [[0, [240, 255, 250]], [0.5, GLOW], [1, shade(TEAL, -0.4)]]), INK, 2);
    ctx.strokeStyle = 'rgba(20,24,40,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-20, -136);
    ctx.lineTo(-4, -120);
    ctx.lineTo(-12, -104);
    ctx.moveTo(16, -140);
    ctx.lineTo(28, -126);
    ctx.stroke();
    void DEEP;
  });
  // The jaw from the front: a wide underbite with fangs.
  at(add, 'jawF', -66, -78, 66, -20, (ctx) => {
    for (let k = 0; k < 8; k++) {
      const x = -42 + k * 12;
      ctx.beginPath();
      ctx.moveTo(x - 5, -62);
      ctx.lineTo(x, -78 + (k % 2) * 6);
      ctx.lineTo(x + 5, -62);
      ctx.closePath();
      fillLine(ctx, lgrad(ctx, 0, -78, 0, -62, [[0, [255, 255, 245]], [1, [190, 200, 210]]]), INK, 2);
    }
    ctx.beginPath();
    ctx.moveTo(-60, -64);
    ctx.lineTo(60, -64);
    ctx.quadraticCurveTo(56, -28, 0, -24);
    ctx.quadraticCurveTo(-56, -28, -60, -64);
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, -60, -64, 60, -24), INK, LW);
    rr(ctx, -20, -52, 40, 14, 5);
    fillLine(ctx, metal(ctx, GOLD, -20, -52, 20, -38), INK, 2.5);
  });
  // A horn seen from the front (the left; mirrored for the right): out from the skull, sweeping up.
  add('hornF', 116, 156, 84 / 116, 130 / 156, (ctx) => {
    ctx.save();
    ctx.translate(84, 130);
    ctx.rotate(0.5);
    ctx.scale(-1, 1);
    horn(ctx, false);
    ctx.restore();
  });
  add('hornGlowF', 140, 180, 96 / 140, 144 / 180, (ctx) => {
    ctx.save();
    ctx.translate(96, 144);
    ctx.rotate(0.5);
    ctx.scale(-1, 1);
    hornGlow(ctx);
    ctx.restore();
  });
  // A pectoral fin from the front (the left; mirrored for the right).
  add('finF', 70, 50, 0.85, 0.3, (ctx, w, h) => {
    const x0 = w * 0.85;
    const y0 = h * 0.3;
    ctx.beginPath();
    ctx.moveTo(x0 + 4, y0 - 8);
    ctx.bezierCurveTo(x0 - 30, y0 - 10, x0 - 56, y0 + 10, x0 - 62, y0 + 30);
    ctx.bezierCurveTo(x0 - 36, y0 + 30, x0 - 16, y0 + 18, x0 + 4, y0 + 10);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, y0 - 10, 0, y0 + 30, [[0, shade(BLUE, 0.35)], [1, shade(BLUE, -0.35)]]), INK, 3.5);
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = rgba(GLOW, 0.7);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, y0 + 1);
      ctx.quadraticCurveTo(x0 - 26, y0 + k * 6, x0 - 46 - k * 3, y0 + 16 + k * 4);
      ctx.stroke();
    }
  });

  // ---- Back view (charging up, away from us) -----------------------------------------------------------------
  at(add, 'backB', -132, -250, 132, -20, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-118, -206);
    ctx.bezierCurveTo(-132, -120, -110, -36, 0, -30);
    ctx.bezierCurveTo(110, -36, 132, -120, 118, -206);
    ctx.bezierCurveTo(60, -226, -60, -226, -118, -206);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -130, -226, 30, -30), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -130, -230, 130, -120, 13, TEAL);
    ctx.beginPath();
    ctx.moveTo(-140, -128);
    ctx.quadraticCurveTo(0, -146, 140, -128);
    ctx.lineTo(140, -20);
    ctx.lineTo(-140, -20);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -140, 0, -30, [[0, shade(BLUE, 0.25)], [1, shade(BLUE, -0.45)]]), INK, 3);
    ctx.fillStyle = lgrad(ctx, 0, -226, 0, -30, [[0, [255, 255, 255], 0.25], [0.3, [255, 255, 255], 0], [1, [0, 20, 60], 0.4]]);
    ctx.fillRect(-140, -230, 280, 210);
    ctx.restore();
    // The tail's root, and the twin thrusters.
    rr(ctx, -26, -230, 52, 70, 14);
    fillLine(ctx, metal(ctx, TEAL, -26, -230, 26, -160), INK, LW);
    for (const y of [-214, -194, -176]) seam(ctx, -20, y, 20, y);
    for (const j of LV.jetsB) {
      ctx.beginPath();
      ctx.arc(j.x, j.y, 26, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, DARK, j.x - 26, j.y - 26, j.x + 26, j.y + 26), INK, LW);
      ctx.beginPath();
      ctx.arc(j.x, j.y, 19, 0, Math.PI * 2);
      fillLine(ctx, metal(ctx, GOLD, j.x - 19, j.y - 19, j.x + 19, j.y + 19), INK, 3);
      ctx.beginPath();
      ctx.arc(j.x, j.y, 12, 0, Math.PI * 2);
      fillLine(ctx, radial(ctx, j.x, j.y, 0, 12, [[0, [230, 255, 250]], [0.5, GLOW], [1, shade(TEAL, -0.4)]]), INK, 2);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        rivet(ctx, j.x + Math.cos(a) * 22.5, j.y + Math.sin(a) * 22.5, 2.2, STEEL);
      }
    }
    for (const s of [-1, 1]) {
      porthole(ctx, s * 100, -150, 7);
      seam(ctx, s * 30, -150, s * 90, -120);
    }
    rivets(ctx, -96, -128, 96, -128, 9, 2.6, GOLD);
    // The keel down its stern between the thrusters, gold-studded.
    ctx.beginPath();
    ctx.moveTo(-12, -150);
    ctx.lineTo(12, -150);
    ctx.lineTo(15, -44);
    ctx.lineTo(0, -32);
    ctx.lineTo(-15, -44);
    ctx.closePath();
    fillLine(ctx, metal(ctx, NAVY, -15, -150, 15, -32, 1.2), INK, 3);
    rivets(ctx, 0, -138, 0, -52, 4, 2.6, GOLD);
    // The exhaust grille under the thrusters, glowing.
    for (const s of [-1, 1]) {
      rr(ctx, s > 0 ? 22 : -84, -56, 62, 13, 6);
      fillLine(ctx, rgba(DEEP), INK, 2.5);
      ctx.save();
      rr(ctx, s > 0 ? 22 : -84, -56, 62, 13, 6);
      ctx.clip();
      glow(ctx, s * 53, -50, 40, GLOW, 0.55);
      ctx.fillStyle = rgba(shade(NAVY, -0.2));
      for (let x = 26; x < 82; x += 8) ctx.fillRect(s > 0 ? x : -x - 3, -56, 3, 13);
      ctx.restore();
    }
    // Gills on its flanks, glowing slits under armoured lips.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = s * (78 + k * 10);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x, -114 + k * 3);
        ctx.quadraticCurveTo(x + s * 6, -98, x, -80 - k * 3);
        ctx.stroke();
        ctx.strokeStyle = rgba(GLOW, 0.95);
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
    // Hull lines round its stern.
    for (const s of [-1, 1]) seam(ctx, s * 20, -40, s * 96, -64);
  });
  // The tail rising from behind, its fluke spread wide.
  at(add, 'tailB', -80, -356, 80, -200, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(-22, -204);
    ctx.lineTo(-14, -300);
    ctx.lineTo(14, -300);
    ctx.lineTo(22, -204);
    ctx.closePath();
    fillLine(ctx, metal(ctx, TEAL, -22, -300, 22, -204), INK, LW);
    ctx.save();
    ctx.clip();
    scales(ctx, -24, -300, 24, -204, 8, TEAL);
    ctx.restore();
    for (const y of [-280, -254, -228]) seam(ctx, -16, y, 16, y);
    ctx.beginPath();
    ctx.moveTo(0, -306);
    ctx.quadraticCurveTo(-36, -312, -74, -350);
    ctx.quadraticCurveTo(-58, -306, -34, -290);
    ctx.quadraticCurveTo(-14, -296, 0, -288);
    ctx.quadraticCurveTo(14, -296, 34, -290);
    ctx.quadraticCurveTo(58, -306, 74, -350);
    ctx.quadraticCurveTo(36, -312, 0, -306);
    ctx.closePath();
    fillLine(ctx, lgrad(ctx, 0, -350, 0, -288, [[0, shade(BLUE, 0.35)], [1, shade(BLUE, -0.4)]]), INK, 3.5);
    ctx.save();
    ctx.clip();
    for (let k = -4; k <= 4; k++) {
      ctx.strokeStyle = rgba(GLOW, 0.5);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(k * 5, -296);
      ctx.quadraticCurveTo(k * 10, -310, k * 16, -334);
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, -300, 9, 0, Math.PI * 2);
    fillLine(ctx, metal(ctx, GOLD, -9, -309, 9, -291), INK, 3);
  });

  return out;
}
