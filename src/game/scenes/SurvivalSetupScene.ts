// Survival, local play: choose the level type (owner, 2026-12-15) and see how the mode works. The mode itself comes
// in a later update, so START waits for it; the choice is saved.
import Phaser from 'phaser';
import { ARENA_TYPES, type ArenaType, MAX_COOP_PLAYERS } from '../../core/modes';
import type { LevelType } from '../../core/types';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { TYPE_NAMES } from '../strings';
import { button, drawPanel, menuBackdrop, text } from '../ui';
import { selector } from '../widgets';

/** A level type's short name in the mode setups: NONE, ICE, CONVEYOR..., RANDOM. */
export function arenaName(t: ArenaType): string {
  if (t === 'regular') return 'NONE';
  if (t === 'random') return 'RANDOM';
  return TYPE_NAMES[t as LevelType].replace(/ Level$/, '').toUpperCase();
}

const HOW = [
  'Robots pour out of portals, and keep coming.',
  'Every 5 seconds they grow as strong as one campaign level further: after 8 minutes, they fight like level 100.',
  'Over time come more robot types, smarter robots and more portals.',
  'Destroyed robots drop power-ups. Grab them to keep up, until you can grow no more and they still can.',
  `You have HP, and every flame hurts. Up to ${MAX_COOP_PLAYERS} players: each one more brings 50% more power-ups.`,
];

export class SurvivalSetupScene extends Phaser.Scene {
  static readonly KEY = 'SurvivalSetup';

  constructor() {
    super(SurvivalSetupScene.KEY);
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.scene.restart();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.scene.start('Menu', { menu: 'survival' });
    const layer = new NavLayer(this, { back });
    const top = header(this, 'SURVIVAL', back, 'LOCAL PLAY');
    const s = c.progress.modes.survival;
    const { width, height } = this.scale;

    const gap = 20;
    const avail = Math.min(1080, width - 60);
    const x0 = (width - avail) / 2;
    const wA = Math.round(avail * 0.4);
    const wH = avail - wA - gap;
    const ph = Math.min(400, height - top - 110);
    const py = top + Math.max(8, (height - top - (ph + 100)) / 2);

    // ---- Arena ----
    const g = this.add.graphics();
    drawPanel(g, x0, py, wA, ph, UI.gold, 18, UI.panel, 0.92);
    text(this, x0 + 18, py + 14, 'ARENA', 15, CSS.cyan, { title: true });
    const artS = Math.min(170, ph * 0.45);
    const ax = x0 + wA / 2;
    const ay = py + 56 + artS / 2;
    const pic = this.add.image(ax, ay, 'lt_regular').setScale(artS / 96);
    const q = text(this, ax, ay, '?', artS * 0.6, CSS.ink, { title: true }).setOrigin(0.5);
    const show = () => {
      pic.setTexture(s.arena === 'random' ? 'lt_regular' : `lt_${s.arena}`).setAlpha(s.arena === 'random' ? 0.35 : 1);
      q.setVisible(s.arena === 'random');
    };
    const rowW = wA - 28;
    const typeSel = selector(this, x0 + 14, ay + artS / 2 + 18, rowW, 46, 'LEVEL TYPE', ARENA_TYPES.map(arenaName), ARENA_TYPES.indexOf(s.arena), (i) => {
      s.arena = ARENA_TYPES[i] as ArenaType;
      c.commit();
      show();
    }, { id: 'arena', valueW: rowW * 0.55 });
    text(this, ax, ay + artS / 2 + 84, 'As big as a campaign level.', 14, CSS.dim).setOrigin(0.5, 0);
    show();

    // ---- How it works ----
    const hx = x0 + wA + gap;
    const g2 = this.add.graphics();
    drawPanel(g2, hx, py, wH, ph, UI.edge, 18, UI.panel, 0.92);
    text(this, hx + 18, py + 14, 'HOW IT WORKS', 15, CSS.cyan, { title: true });
    let y = py + 50;
    for (const line of HOW) {
      text(this, hx + 22, y, '•', 16, CSS.gold);
      const t = text(this, hx + 40, y, line, 15, CSS.ink, { style: { wordWrap: { width: wH - 64 } } });
      y += t.height + 10;
    }

    const sy = Math.min(height - 40, py + ph + 50);
    const start = button(this, width / 2, sy, 300, 54, 'START SURVIVAL', () => {}, { accent: UI.lime, size: 22, navId: 'start' });
    start.setEnabled(false);
    text(this, width / 2 + 166, sy, 'Survival arrives in a\nlater update. Your choice\nis saved.', 13, CSS.mute).setOrigin(0, 0.5);
    layer.initial(typeSel.nav);
  }
}
