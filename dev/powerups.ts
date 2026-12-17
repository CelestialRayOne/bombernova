// Every power-up icon in one place (owner, 2026-12-17: "I'll pick them one by one and tell you what to change"):
// /dev/powerups.html on the dev server. Big, on a dark floor and on the ice level's light one at the size it lies
// there, and the picture alone.
import { SPECIALS } from '../src/core/progress';
import type { SpecialId } from '../src/core/types';
import { PANEL, paintPowerGlyph, paintPowerPanel, POWER_ARTS, type PowerArt } from '../src/game/art/powerIcons';
import { BASIC_NAMES } from '../src/game/strings';

const EXTRA: Partial<Record<PowerArt, string>> = {
  bombs: 'Battle: +1 BOMB', range: 'Battle: FLAME UP', speed: 'Battle: SPEED UP',
  curse: 'Battle', scraps: 'A hidden upgrade with everything maxed', hidden: 'The HUD, before the hidden upgrade is found',
};

function nameOf(id: PowerArt): string {
  if (id in BASIC_NAMES) return BASIC_NAMES[id as keyof typeof BASIC_NAMES];
  if (id in SPECIALS) return SPECIALS[id as SpecialId].name;
  return id === 'curse' ? 'Curse' : id === 'scraps' ? 'Scraps' : 'Hidden upgrade';
}

function canvas(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  return c;
}

/** The panel lying on a floor tile, at the size it has in a level (most of a 96 px tile). */
function onFloor(id: PowerArt, a: string, b: string): HTMLCanvasElement {
  return canvas(96, 96, (ctx) => {
    ctx.fillStyle = a;
    ctx.fillRect(0, 0, 96, 96);
    ctx.fillStyle = b;
    ctx.fillRect(4, 4, 88, 88);
    const big = canvas(PANEL, PANEL, (c) => paintPowerPanel(c, PANEL, id));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(big, 6, 2, 84, 84);
  });
}

const grid = document.getElementById('grid')!;
for (const id of POWER_ARTS) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h2>${nameOf(id)}</h2><div class="id">${id}${EXTRA[id] ? ` · ${EXTRA[id]}` : ''}</div>`;
  const row = document.createElement('div');
  row.className = 'row';
  row.append(
    canvas(PANEL, PANEL, (ctx) => paintPowerPanel(ctx, PANEL, id)),
    onFloor(id, '#0d1a36', '#1d3b6b'),
    onFloor(id, '#5fb2dd', '#9fe3ff'),
    canvas(48, 48, (ctx) => paintPowerGlyph(ctx, 48, id)),
  );
  card.append(row);
  grid.append(card);
}
