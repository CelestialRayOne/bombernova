// Survival, local play: choose the level type (owner, 2026-12-15) and Classic or Escalating hazards (owner,
// 2026-12-16: Escalating peaks after 500 s, with the players' power), see how the mode works, and start: alone, or
// with friends on this PC (the lobby first). The choices are saved, with the best times.
import Phaser from 'phaser';
import { ARENA_TYPES, type ArenaType, HAZARDS, MAX_COOP_PLAYERS, SURVIVAL_COLS, survivalPeak } from '../../core/modes';
import { BOARD_TYPES, boardOf } from '../../core/scores';
import { DIFFICULTY_SCORE, ESCALATING_SCORE, SURVIVAL_DIFFICULTIES, type SurvivalDifficulty } from '../../core/survivalRules';
import { type LevelType, ROWS } from '../../core/types';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { TYPE_NAMES } from '../strings';
import { button, drawPanel, formatScore, menuBackdrop, text } from '../ui';
import { selector } from '../widgets';
import { newRun } from '../match';

/** A level type's short name in the mode setups: NONE, ICE, CONVEYOR..., RANDOM. */
export function arenaName(t: ArenaType): string {
  if (t === 'regular') return 'NONE';
  if (t === 'random') return 'RANDOM';
  return TYPE_NAMES[t as LevelType].replace(/ Level$/, '').toUpperCase();
}

/** What each difficulty means, in words (owner, 2026-12-16: the setup gives no numbers on how the robots grow). */
const DIFFICULTY_TEXT: Readonly<Record<SurvivalDifficulty, string>> = {
  easy: `Easy: the robots grow stronger more slowly, and the bricks hide more power-ups. Scores x${DIFFICULTY_SCORE.easy}.`,
  normal: 'Normal: the robots grow at the pace Survival was made for.',
  hard: `Hard: the robots grow stronger faster, and the bricks hide fewer power-ups. Scores x${DIFFICULTY_SCORE.hard}.`,
};

const HOW = [
  'Robots pour out of portals, and keep coming.',
  'They keep growing stronger the longer you last.',
  'Over time come more robot types, smarter robots and more portals.',
  'Destroyed robots drop power-ups. Grab them to keep up, until you can grow no more and they still can.',
  `You have HP, and every flame hurts. Up to ${MAX_COOP_PLAYERS} players: each one more brings 50% more power-ups.`,
  `Every robot you destroy scores, more the longer you have lasted; Escalating hazards score x${ESCALATING_SCORE}.`,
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
    text(this, x0 + 18, py + 14, `ARENA · ${SURVIVAL_COLS} x ${ROWS}`, 15, CSS.cyan, { title: true });
    const artS = Math.min(96, ph * 0.22);
    const ax = x0 + wA / 2;
    const ay = py + 56 + artS / 2;
    const pic = this.add.image(ax, ay, 'lt_regular').setScale(artS / 96);
    const q = text(this, ax, ay, '?', artS * 0.6, CSS.ink, { title: true }).setOrigin(0.5);
    const rowW = wA - 28;
    const rowY = ay + artS / 2 + 12;
    const desc = text(this, x0 + 18, rowY + 152, '', 14, CSS.dim, { style: { wordWrap: { width: wA - 36 } } });
    // Easy, Normal or Hard (owner, 2026-12-17), without the numbers (owner, 2026-12-16: the setup doesn't give them).
    selector(this, x0 + 14, rowY + 100, rowW, 44, 'DIFFICULTY', SURVIVAL_DIFFICULTIES.map((d) => d.toUpperCase()), SURVIVAL_DIFFICULTIES.indexOf(s.difficulty), (i) => {
      s.difficulty = SURVIVAL_DIFFICULTIES[i]!;
      c.commit();
      show();
    }, { id: 'difficulty', valueW: rowW * 0.55 });
    const hazards = selector(this, x0 + 14, rowY + 50, rowW, 44, 'HAZARDS', ['CLASSIC', 'ESCALATING'], HAZARDS.indexOf(s.hazards), (i) => {
      s.hazards = HAZARDS[i]!;
      c.commit();
      show();
    }, { id: 'hazards', valueW: rowW * 0.55 });
    const show = () => {
      pic.setTexture(s.arena === 'random' ? 'lt_regular' : `lt_${s.arena}`).setAlpha(s.arena === 'random' ? 0.35 : 1);
      q.setVisible(s.arena === 'random');
      hazards.setEnabled(s.arena !== 'regular');
      desc.setText(`${s.arena === 'regular'
        ? 'A plain arena: bricks, steel and robots.'
        : s.hazards === 'classic'
          ? 'The level type at its simplest all game.'
          : `The level type grows with the robots, up to the hardest campaign version after ${survivalPeak(s.difficulty)} seconds.`}\n${DIFFICULTY_TEXT[s.difficulty]}`);
    };
    const typeSel = selector(this, x0 + 14, rowY, rowW, 44, 'LEVEL TYPE', ARENA_TYPES.map(arenaName), ARENA_TYPES.indexOf(s.arena), (i) => {
      s.arena = ARENA_TYPES[i] as ArenaType;
      c.commit();
      show();
    }, { id: 'arena', valueW: rowW * 0.55 });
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

    // Alone straight in; with friends on this PC, the lobby first (each joins on their controller or keys); and the
    // scoreboards (owner, 2026-12-17).
    const sy = Math.min(height - 40, py + ph + 50);
    const bw = Math.min(300, (Math.min(1080, width - 60) - 40) / 3);
    button(this, width / 2 - bw - 20, sy, bw, 54, 'START SURVIVAL', () => {
      c.commit();
      this.scene.start('Play', { level: 1, survival: newRun(s, null) });
    }, { navId: 'start' });
    button(this, width / 2, sy, bw, 54, 'WITH FRIENDS', () => {
      c.commit();
      this.scene.start('Lobby', { mode: 'survival' });
    }, { navId: 'friends' });
    button(this, width / 2 + bw + 20, sy, bw, 54, 'SCOREBOARDS', () => {
      c.commit();
      this.scene.start('Scores', { type: s.arena === 'random' ? 'all' : s.arena });
    }, { navId: 'scores' });
    // The best score alone on this level type (every type: RANDOM).
    const types = s.arena === 'random' ? BOARD_TYPES : [s.arena];
    const high = Math.max(0, ...types.map((t) => boardOf(s.scores ?? {}, t, false)[0]?.score ?? 0));
    if (high > 0) text(this, width / 2, sy - 44, `HIGH SCORE HERE: ${formatScore(high)}`, 15, CSS.gold, { title: true }).setOrigin(0.5);
    layer.initial(typeSel.nav);
  }
}
