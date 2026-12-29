// The Hall of Fame (owner, 2026-12-29, from the main menu): Survival's scoreboards (owner, 2026-12-17: the ten best of
// every level type, the plain arena too, and of them all, solo and co-op apart), the co-op campaign's high scores level by
// level, and the player's Nova Ratings. The Survival setup and a run's result card open it too.
import Phaser from 'phaser';
import { coopScoreOf, coopTotal } from '../../core/coopScore';
import { BOSSES, levelInfo } from '../../core/levels';
import { BOARD_TYPES, boardOf, type OverallEntry, overallBoard, type ScoreEntry } from '../../core/scores';
import type { SurvivalDifficulty } from '../../core/survivalRules';
import { type CampaignKind, LEVEL_COUNT, type LevelType } from '../../core/types';
import { tierOf } from '../../net/rating';
import { CSS, UI } from '../config';
import { NavLayer } from '../nav';
import { header } from '../screens';
import { ctx } from '../services';
import { askStandings, devRating, lastStandings } from '../standings';
import { TYPE_NAMES } from '../strings';
import { button, clockOf, drawPanel, formatScore, menuBackdrop, text } from '../ui';
import { selector } from '../widgets';

/** A board's name: the level type's (PLAIN ARENA for the one with none), or ALL LEVEL TYPES. */
export function boardName(t: LevelType | 'all'): string {
  if (t === 'all') return 'ALL LEVEL TYPES';
  if (t === 'regular') return 'PLAIN ARENA';
  return TYPE_NAMES[t].toUpperCase();
}

/** A difficulty's name (owner, 2026-12-17: Easy, Normal, Hard). */
export const DIFFICULTY_NAMES: Readonly<Record<SurvivalDifficulty, string>> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export interface ScoresData {
  tab?: 'survival' | 'coop';
  /** The board to open on (default: all of them). */
  type?: LevelType | 'all';
  coop?: boolean;
  /** Co-op's scores: which campaign's (default: the one being played), and which ten levels. */
  campaign?: CampaignKind;
  page?: number;
  /** Where BACK goes (default: the Survival setup). */
  from?: 'Title' | 'SurvivalSetup';
}

const TABS = [{ id: 'survival', label: 'SURVIVAL' }, { id: 'coop', label: 'CO-OP CAMPAIGN' }] as const;
const KINDS: readonly CampaignKind[] = ['soft', 'hard'];
/** Levels to a page of co-op's scores. */
const PAGE = 10;

interface Column {
  key: string;
  label: string;
  /** Its share of the table's width. */
  share: number;
}

export class ScoresScene extends Phaser.Scene {
  static readonly KEY = 'Scores';
  private view: Required<ScoresData> = { tab: 'survival', type: 'all', coop: false, campaign: 'soft', page: 0, from: 'SurvivalSetup' };
  private table: Phaser.GameObjects.Container | null = null;

  constructor() {
    super(ScoresScene.KEY);
  }

  init(data: ScoresData): void {
    const p = ctx().progress;
    const campaign = data?.campaign ?? p.campaign;
    const scored = Object.keys(p.coop[campaign].best).map(Number);
    this.view = {
      tab: data?.tab ?? 'survival', type: data?.type ?? 'all', coop: data?.coop ?? false, campaign,
      // On the furthest level scored.
      page: data?.page ?? Math.floor((Math.max(1, ...scored) - 1) / PAGE), from: data?.from ?? 'SurvivalSetup',
    };
    this.table = null;
  }

  create(): void {
    const c = ctx();
    const v = this.view;
    c.music('musicMenu');
    const rebuild = () => this.scene.restart(v);
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    menuBackdrop(this);
    const go = (tab: 'survival' | 'coop') => {
      if (tab === v.tab) return;
      c.sfx('uiClick');
      this.scene.restart({ ...v, tab });
    };
    const back = () => this.scene.start(v.from);
    const layer = new NavLayer(this, { back, tabs: () => go(v.tab === 'coop' ? 'survival' : 'coop') });
    const top = header(this, 'HALL OF FAME', back);
    const { width, height } = this.scale;
    const compact = height < 620;
    const avail = Math.min(1080, width - 60);
    const x0 = (width - avail) / 2;

    // ---- The two boards' tabs, and the player's Nova Ratings beside them ----
    const rowY = top + (compact ? 2 : 10);
    const rowH = compact ? 42 : 54;
    const tw = Math.min(200, avail * 0.2);
    TABS.forEach((t, i) => button(this, x0 + tw / 2 + i * (tw + 10), rowY + rowH / 2, tw, compact ? 36 : 44, t.label, () => go(t.id), {
      muted: t.id !== v.tab, size: Math.min(16, tw * 0.085), navId: `tab:${t.id}`,
    }));
    const rx = x0 + 2 * (tw + 10) + 10;
    this.ratings(rx, rowY, x0 + avail - rx, rowH);

    const pickY = rowY + rowH + (compact ? 6 : 14);
    const tableY = pickY + (compact ? 48 : 58);
    const sh = compact ? 40 : 46;
    const wide = Math.round(avail * 0.6);
    const draw = () => (v.tab === 'coop' ? this.coopTable(x0, tableY, avail, height) : this.survivalTable(x0, tableY, avail, height));
    if (v.tab === 'coop') {
      const pages = Array.from({ length: LEVEL_COUNT / PAGE }, (_, k) => `LEVELS ${k * PAGE + 1}-${(k + 1) * PAGE}`);
      const pick = selector(this, x0, pickY, wide, sh, 'LEVELS', pages, v.page, (i) => {
        v.page = i;
        draw();
      }, { id: 'levels', valueW: Math.round(wide * 0.62) });
      selector(this, x0 + wide + 20, pickY, avail - wide - 20, sh, 'CAMPAIGN', ['SOFTCORE', 'HARDCORE'], KINDS.indexOf(v.campaign), (i) => {
        v.campaign = KINDS[i]!;
        draw();
      }, { id: 'campaign', valueW: Math.min(180, avail * 0.21) });
      layer.initial(pick.nav);
    } else {
      const boards: (LevelType | 'all')[] = ['all', ...BOARD_TYPES];
      const pick = selector(this, x0, pickY, wide, sh, 'BOARD', boards.map(boardName), boards.indexOf(v.type), (i) => {
        v.type = boards[i]!;
        draw();
      }, { id: 'board', valueW: Math.round(wide * 0.62) });
      selector(this, x0 + wide + 20, pickY, avail - wide - 20, sh, 'PLAYERS', ['SOLO', 'CO-OP'], v.coop ? 1 : 0, (i) => {
        v.coop = i === 1;
        draw();
      }, { id: 'players', valueW: Math.min(160, avail * 0.2) });
      layer.initial(pick.nav);
    }
    draw();
  }

  /** The player's Nova Rating in each ranked mode (owner, 2026-12-29), or why there is none to show. */
  private ratings(x: number, y: number, w: number, h: number): void {
    const cw = (w - 12) / 2;
    const chips = (['battle', 'survival'] as const).map((mode, i) => {
      const cx = x + i * (cw + 12);
      const g = this.add.graphics();
      drawPanel(g, cx, y, cw, h, UI.gold, 10, UI.panel, 0.92);
      text(this, cx + 14, y + h * 0.3, 'NOVA RATING', 11, CSS.gold, { title: true }).setOrigin(0, 0.5);
      text(this, cx + 14, y + h * 0.68, mode.toUpperCase(), 15, CSS.dim, { title: true }).setOrigin(0, 0.5);
      return {
        mode,
        big: text(this, cx + cw - 14, y + h * 0.36, '', 22, CSS.ink, { title: true }).setOrigin(1, 0.5),
        small: text(this, cx + cw - 14, y + h * 0.76, '', 11, CSS.dim, { title: true }).setOrigin(1, 0.5),
      };
    });
    const show = () => {
      const st = lastStandings();
      for (const c of chips) {
        if (!c.big.active) return;
        if (typeof st === 'object' && st) {
          const mine = st[c.mode];
          const tier = tierOf(mine.rating);
          c.big.setText(`${mine.rating}`).setColor(CSS.ink);
          c.small.setText(`${tier.name}  ·  ${mine.games} GAME${mine.games === 1 ? '' : 'S'}`).setColor(tier.color);
        } else {
          c.big.setText(st === null ? '...' : '-').setColor(CSS.dim);
          c.small.setText(st === 'closed' ? 'OPENS AT RELEASE' : st === 'offline' ? 'NO ANSWER JUST NOW' : '').setColor(CSS.dim);
        }
      }
    };
    devRating();
    show();
    void askStandings().then(show);
  }

  /** An empty table with its headings; `line` puts a row in it, cells by column. */
  private grid(x0: number, y0: number, w: number, height: number, edge: number, columns: readonly Column[], headline = 0) {
    this.table?.destroy();
    const cont = this.add.container(0, 0);
    this.table = cont;
    const rowH = Math.max(20, Math.min(40, (height - y0 - headline - 44) / 11));
    const ph = rowH * 11 + 30 + headline;
    const g = this.add.graphics();
    drawPanel(g, x0, y0, w, ph, edge, 18, UI.panel, 0.92);
    cont.add(g);
    let x = x0 + 22;
    const cols = columns.map((c) => {
      const at = x;
      x += c.share * (w - 44);
      return { ...c, x: at };
    });
    const hy = y0 + 22 + headline;
    for (const col of cols) cont.add(text(this, col.x, hy, col.label, 13, CSS.dim, { title: true }).setOrigin(0, 0.5));
    const line = (k: number, cell: Record<string, string>, look: (key: string) => { color: string; big?: boolean }) => {
      const y = hy + rowH * (k + 1);
      if (k % 2 === 0) {
        g.fillStyle(0xffffff, 0.04);
        g.fillRect(x0 + 10, y - rowH / 2, w - 20, rowH);
      }
      for (const col of cols) {
        const { color, big } = look(col.key);
        cont.add(text(this, col.x, y, cell[col.key] ?? '', Math.min(big ? 18 : 15, rowH * 0.62), color, { title: !!big }).setOrigin(0, 0.5));
      }
    };
    return { cont, ph, line };
  }

  /** The co-op campaign's score, and ten of its levels: each one's best (owner, 2026-12-29). */
  private coopTable(x0: number, y0: number, w: number, height: number): void {
    const v = this.view;
    const board = ctx().progress.coop[v.campaign];
    const total = coopTotal(board);
    const { cont, line } = this.grid(x0, y0, w, height, v.campaign === 'hard' ? UI.red : UI.gold, [
      { key: 'level', label: 'LEVEL', share: 0.1 }, { key: 'type', label: 'LEVEL TYPE', share: 0.27 }, { key: 'score', label: 'BEST SCORE', share: 0.17 },
      { key: 'deaths', label: 'DEATHS', share: 0.13 }, { key: 'time', label: 'TIME', share: 0.1 }, { key: 'players', label: 'PLAYERS', share: 0.11 }, { key: 'date', label: 'DATE', share: 0.12 },
    ], 36);
    const hy = y0 + 28;
    const label = text(this, x0 + 22, hy, 'CAMPAIGN SCORE', 15, CSS.dim, { title: true }).setOrigin(0, 0.5);
    cont.add(label);
    cont.add(text(this, label.x + label.width + 14, hy, formatScore(total.score), 26, CSS.gold, { title: true }).setOrigin(0, 0.5));
    const sum = total.levels ? `${total.levels}/${LEVEL_COUNT} LEVELS  ·  ${total.deathless} DEATHLESS` : 'CLEAR LEVELS IN CO-OP TO SCORE';
    cont.add(text(this, x0 + w - 22, hy, sum, 14, CSS.dim, { title: true }).setOrigin(1, 0.5));
    for (let k = 0; k < PAGE; k++) {
      const level = v.page * PAGE + k + 1;
      const b = board.best[level];
      if (!b) {
        // Nothing about a level not cleared: it may not be open yet (owner: no details for locked levels).
        line(k, { level: `${level}`, score: '-' }, () => ({ color: CSS.mute }));
        continue;
      }
      const li = levelInfo(level);
      const boss = li.boss ? BOSSES[level / 10 - 1]?.name : null;
      line(k, {
        level: `${level}`, type: boss ? boss.toUpperCase() : TYPE_NAMES[li.type].toUpperCase(), score: formatScore(coopScoreOf(level, b)),
        deaths: b.deaths ? `${b.deaths}` : 'DEATHLESS', time: clockOf(b.time), players: `${b.players}`, date: b.date,
      }, (key) => (key === 'score' ? { color: CSS.gold, big: true } : key === 'level' ? { color: CSS.cyan, big: true } : { color: key === 'deaths' && !b.deaths ? CSS.lime : CSS.dim }));
    }
  }

  /** The Survival board picked: a row for each of its scores, best first. */
  private survivalTable(x0: number, y0: number, w: number, height: number): void {
    const { type: board, coop } = this.view;
    const all = board === 'all';
    const saved = ctx().progress.modes.survival.scores ?? {};
    const rows: (ScoreEntry | OverallEntry)[] = all ? overallBoard(saved, coop) : [...boardOf(saved, board, coop)];
    // (How many played only shows on the co-op boards: a solo one is always one.)
    const k0 = all ? 0.86 : 1.06;
    const { cont, ph, line } = this.grid(x0, y0, w, height, all ? UI.gold : UI.edge, [
      { key: 'rank', label: '#', share: 0.05 }, { key: 'score', label: 'SCORE', share: 0.15 * k0 }, ...(all ? [{ key: 'type', label: 'LEVEL TYPE', share: 0.19 }] : []),
      { key: 'hazards', label: 'HAZARDS', share: 0.14 * k0 }, { key: 'difficulty', label: 'DIFFICULTY', share: 0.13 * k0 }, { key: 'time', label: 'LASTED', share: 0.1 * k0 },
      { key: 'kills', label: 'ROBOTS', share: 0.1 * k0 }, ...(coop ? [{ key: 'players', label: 'PLAYERS', share: 0.09 * k0 }] : []), { key: 'date', label: 'DATE', share: 0.13 },
    ]);
    if (!rows.length) {
      cont.add(text(this, x0 + w / 2, y0 + ph / 2, `No scores here yet. Play ${coop ? 'a run with friends' : 'a run'} to get on this board.`, 18, CSS.mute).setOrigin(0.5));
      return;
    }
    rows.forEach((e, k) => {
      const type = 'type' in e ? e.type : (board as LevelType);
      line(k, {
        rank: `${k + 1}`, score: formatScore(e.score), type: boardName(type), hazards: type === 'regular' ? '-' : e.escalating ? 'ESCALATING' : 'CLASSIC',
        difficulty: DIFFICULTY_NAMES[e.difficulty].toUpperCase(), time: clockOf(e.time), kills: `${e.kills}`, players: `${e.players}`, date: e.date,
      }, (key) => (key === 'score' ? { color: k === 0 ? CSS.gold : CSS.ink, big: true } : key === 'rank' ? { color: k === 0 ? CSS.gold : CSS.cyan, big: true } : { color: CSS.dim }));
    });
  }
}
