// Battle, local play: the match setup (owner, 2026-12-15). Arena (level type, Classic or Escalating hazards), rules
// (rounds as "first to N", no time limit, sudden death off by default and from 3:00 when on, teams), power-ups found
// in bricks (two sliders: 50% of bricks, 10% special by default) and up to 8 players (you, bots Easy / Normal / Hard,
// and friends on this PC). The setup is saved as you change it. START: with friends, the lobby first, where each one
// joins on their controller or keys.
import Phaser from 'phaser';
import {
  ARENA_TYPES, type ArenaType, BATTLE_PEAK, battlePlayers, battleProblem, BOT_LEVELS, FIRST_TO, HAZARDS, MAX_BATTLE_PLAYERS,
  SUDDEN_DEATH_AT, TEAM_COUNT,
} from '../../core/modes';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { button, drawPanel, menuBackdrop, text } from '../ui';
import { selector, slider } from '../widgets';
import { newMatch } from '../match';
import { wornSuit } from '../../core/skins';
import { arenaName } from './SurvivalSetupScene';

export const TEAM_NAMES = ['RED', 'BLUE', 'GREEN', 'YELLOW'] as const;
export const TEAM_CSS = ['#ff5a6a', '#3ea0ff', '#9bff4a', '#ffc93c'] as const;

export function roundsName(n: number): string {
  return n === 1 ? 'ONE ROUND' : `FIRST TO ${n} (OF ${n * 2 - 1})`;
}

export function timeName(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class BattleSetupScene extends Phaser.Scene {
  static readonly KEY = 'BattleSetup';

  constructor() {
    super(BattleSetupScene.KEY);
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const rebuild = () => this.scene.restart();
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const back = () => this.scene.start('Menu', { menu: 'battle' });
    const layer = new NavLayer(this, { back });
    const top = header(this, 'BATTLE', back, 'LOCAL PLAY');
    const b = c.progress.modes.battle;
    const save = () => c.commit();
    const { width, height } = this.scale;

    const gap = 16;
    const avail = Math.min(1230, width - 50);
    const x0 = (width - avail) / 2;
    const wA = Math.round(avail * 0.27);
    const wR = Math.round(avail * 0.355);
    const wP = avail - wA - wR - gap * 2;
    const ph = Math.min(430, height - top - 104);
    // The panels, the status line and START as one block, centred in the space under the title.
    const py = top + Math.max(6, (height - top - (ph + 118)) / 2);
    const panel = (x: number, w: number, title: string, accent: number) => {
      const g = this.add.graphics();
      drawPanel(g, x, py, w, ph, accent, 18, UI.panel, 0.92);
      text(this, x + 18, py + 14, title, 15, CSS.cyan, { title: true });
    };

    // ---- Arena ----
    panel(x0, wA, 'ARENA', UI.magenta);
    const artS = Math.min(132, ph * 0.32, wA - 60);
    const ax = x0 + wA / 2;
    const ay = py + 50 + artS / 2;
    const pic = this.add.image(ax, ay, 'lt_regular').setScale(artS / 96);
    const q = text(this, ax, ay, '?', artS * 0.6, CSS.ink, { title: true }).setOrigin(0.5);
    const rowW = wA - 24;
    const rh = Math.min(46, (ph - artS - 70) / 4);
    let y = ay + artS / 2 + 14;
    const desc = text(this, x0 + 16, y + rh * 2 + 20, '', 14, CSS.dim, { style: { wordWrap: { width: wA - 32 } } });
    const hazards = selector(this, x0 + 12, y + rh + 8, rowW, rh, 'HAZARDS', ['CLASSIC', 'ESCALATING'], HAZARDS.indexOf(b.hazards), (i) => {
      b.hazards = HAZARDS[i]!;
      save();
      showArena();
    }, { id: 'hazards', valueW: rowW * 0.55 });
    const showArena = () => {
      const t = b.arena;
      pic.setTexture(t === 'random' ? 'lt_regular' : `lt_${t}`).setAlpha(t === 'random' ? 0.35 : 1);
      q.setVisible(t === 'random');
      hazards.setEnabled(t !== 'regular');
      desc.setText(t === 'regular'
        ? 'A plain arena: bricks, steel and each other.'
        : b.hazards === 'classic'
          ? 'The level type at its simplest all round long: only 1x1 meteors, the fewest train tracks...'
          : `The level type grows over the round, up to how the hardest campaign levels look after ${timeName(BATTLE_PEAK)}.`);
    };
    const typeSel = selector(this, x0 + 12, y, rowW, rh, 'TYPE', ARENA_TYPES.map(arenaName), ARENA_TYPES.indexOf(b.arena), (i) => {
      b.arena = ARENA_TYPES[i] as ArenaType;
      save();
      showArena();
    }, { id: 'arena', valueW: rowW * 0.62 });
    showArena();

    // ---- Rules ----
    const rx = x0 + wA + gap;
    panel(rx, wR, 'RULES', UI.cyan);
    const rrh = Math.min(50, (ph - 64) / 5 - 7);
    const rw = wR - 24;
    y = py + 48;
    const step = rrh + 7;
    selector(this, rx + 12, y, rw, rrh, 'ROUNDS', FIRST_TO.map(roundsName), FIRST_TO.indexOf(b.firstTo), (i) => {
      b.firstTo = FIRST_TO[i]!;
      save();
    }, { id: 'rounds', valueW: rw * 0.56 });
    // Rounds have no time limit (owner); sudden death, when on, closes the walls in from 3:00.
    selector(this, rx + 12, y + step, rw, rrh, 'SUDDEN DEATH', ['OFF', `FROM ${timeName(SUDDEN_DEATH_AT)}`], b.suddenDeath ? 1 : 0, (i) => {
      b.suddenDeath = i === 1;
      save();
    }, { id: 'sudden', valueW: rw * 0.46 });
    selector(this, rx + 12, y + step * 2, rw, rrh, 'TEAMS', ['FREE FOR ALL', 'TEAMS'], b.teams ? 1 : 0, (i) => {
      b.teams = i === 1;
      save();
      // The players list gets (or loses) its team column.
      this.scene.restart();
    }, { id: 'teams', valueW: rw * 0.46 });
    // Owner: the share of bricks with a power-up, and the chance a power-up is upgraded to a special one.
    const narrow = rw < 400;
    slider(this, rx + 12, y + step * 3, rw, rrh, narrow ? 'POWER-UPS' : 'BRICK POWER-UPS', b.powerups, (v) => {
      b.powerups = v;
    }, { id: 'powerups', onRelease: save, accent: UI.gold });
    slider(this, rx + 12, y + step * 4, rw, rrh, narrow ? 'SPECIALS' : 'SPECIAL CHANCE', b.specials, (v) => {
      b.specials = v;
    }, { id: 'specials', onRelease: save, accent: UI.magenta });

    // ---- Players ----
    const px = rx + wR + gap;
    panel(px, wP, `PLAYERS (UP TO ${MAX_BATTLE_PLAYERS})`, UI.lime);
    const prh = Math.min(40, (ph - 56) / MAX_BATTLE_PLAYERS - 4);
    const pw = wP - 24;
    // With teams on, a team column; without, the two others share the row.
    const kindW = Math.round(pw * (b.teams ? 0.33 : 0.45));
    const lvlW = Math.round(pw * (b.teams ? 0.3 : 0.45));
    const teamW = pw - 40 - kindW - lvlW - 8;
    const rows = b.slots.map((s, i) => {
      const ry = py + 46 + i * (prh + 4);
      text(this, px + 20, ry + prh / 2, `${i + 1}`, 16, CSS.dim, { title: true }).setOrigin(0.5);
      const lx = px + 36;
      const kind = i === 0
        ? (text(this, lx + 14, ry + prh / 2, 'YOU', 16, CSS.lime, { title: true }).setOrigin(0, 0.5), null)
        : selector(this, lx, ry, kindW, prh, '', ['BOT', 'PLAYER', 'EMPTY'], s.kind === 'empty' ? 2 : s.kind === 'player' ? 1 : 0, (k) => {
          s.kind = k === 0 ? 'bot' : k === 1 ? 'player' : 'empty';
          save();
          refreshPlayers();
        }, { id: `slot${i}`, valueW: kindW - 8, size: 15 });
      const lvl = i === 0 ? null : selector(this, lx + kindW + 4, ry, lvlW, prh, '', BOT_LEVELS.map((l) => l.toUpperCase()), BOT_LEVELS.indexOf(s.bot), (k) => {
        s.bot = BOT_LEVELS[k]!;
        save();
      }, { id: `bot${i}`, valueW: lvlW - 8, size: 15, accent: UI.gold });
      const team = b.teams ? selector(this, lx + kindW + lvlW + 8, ry, teamW, prh, '', TEAM_NAMES.slice(0, TEAM_COUNT), s.team, (k) => {
        s.team = k;
        save();
        refreshPlayers();
      }, { id: `team${i}`, valueW: teamW - 8, size: 14, valueColor: (k) => TEAM_CSS[k] ?? CSS.ink }) : null;
      return { s, kind, lvl, team };
    });
    const status = text(this, width / 2, py + ph + 22, '', 16, CSS.dim).setOrigin(0.5);
    const refreshPlayers = () => {
      for (const r of rows) {
        r.lvl?.setEnabled(r.s.kind === 'bot');
        r.team?.setEnabled(r.s.kind !== 'empty');
      }
      const problem = battleProblem(b);
      const n = battlePlayers(b);
      const people = b.slots.filter((s) => s.kind === 'player').length;
      const teams = new Set(b.slots.filter((s) => s.kind !== 'empty').map((s) => s.team)).size;
      status.setText(problem ?? `${n} players${people > 1 ? ` (${people} on this PC)` : ''}  ·  ${b.teams ? `${teams} teams` : 'every cadet for themselves'}  ·  flames kill instantly, no upgrades`);
      status.setColor(problem ? CSS.red : CSS.dim);
      start.setEnabled(!problem);
    };

    // ---- Start: straight in, or the lobby first when friends play too ----
    const sy = Math.min(height - 40, py + ph + 66);
    const start = button(this, width / 2, sy, 300, 54, 'START BATTLE', () => {
      if (battleProblem(b)) return;
      save();
      const people = b.slots.filter((s) => s.kind === 'player').length;
      if (people > 1) this.scene.start('Lobby', { mode: 'battle', need: people });
      else this.scene.start('Play', { level: 1, battle: newMatch(b, null, undefined, wornSuit(ctx().progress)) });
    }, { navId: 'start' });
    refreshPlayers();

    layer.initial(typeSel.nav);
  }
}
