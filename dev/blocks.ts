// Every level type's border, floor, solid walls and bricks in one place: /dev/blocks.html on the dev server. A corner of an
// arena painted as WorldView lays it out, and the type's picture from the level map.
import { SPECIAL_TYPES, type LevelType } from '../src/core/types';
import { LEVEL_ART, paintLevelArt } from '../src/game/art/levelArt';
import { crateVariants } from '../src/game/art/textures';
import { THEMES } from '../src/game/art/themes';
import { CRATE_RISE, paintBorder, paintCrate, paintFloor, paintWall } from '../src/game/art/tiles';
import { T, WALL_RISE } from '../src/game/config';
import { TYPE_NAMES } from '../src/game/strings';

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number, paint: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  return c;
}

// b: brick, #: solid, .: floor.
const MAP = ['.bb..b', '.#b#.#', 'bb...b', 'b#.#b#'];

function corner(type: LevelType): HTMLCanvasElement {
  const th = THEMES[type];
  const top = WALL_RISE + 8;
  const W = MAP[0]!.length + 1;
  const H = MAP.length + 1;
  const c = canvas(W * T, H * T + top, (ctx) => {
    const put = (x: number, y: number, rise: number, flush: boolean, paint: (c2: Ctx) => void) => {
      ctx.save();
      ctx.translate(x * T, y * T + top - rise + (flush ? rise : 0));
      paint(ctx);
      ctx.restore();
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = (x * 7 + y * 13 + ((x * y) % 5)) % 7 === 0 ? 1 : (x * 3 + y) % 11 === 0 ? 2 : 0;
      put(x, y, 0, false, (k) => paintFloor(k, th, (x + y) % 2 === 0, v));
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!x || !y) put(x, y, WALL_RISE, y > 0, (k) => paintBorder(k, th, (x + y) % 5 === 0 ? 1 : 0));
      else if (MAP[y - 1]![x - 1] === '#') put(x, y, WALL_RISE, false, (k) => paintWall(k, th));
      else if (MAP[y - 1]![x - 1] === 'b') put(x, y, CRATE_RISE, false, (k) => paintCrate(k, th, (x * 2 + y) % crateVariants(type)));
    }
  });
  c.style.width = `${W * T * 0.68}px`;
  return c;
}

const grid = document.getElementById('grid')!;
for (const type of ['regular', ...SPECIAL_TYPES] as LevelType[]) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h2>${TYPE_NAMES[type]}</h2>`;
  const row = document.createElement('div');
  row.className = 'row';
  row.append(corner(type), canvas(LEVEL_ART, LEVEL_ART, (ctx) => paintLevelArt(ctx, type)));
  card.append(row);
  grid.append(card);
}
