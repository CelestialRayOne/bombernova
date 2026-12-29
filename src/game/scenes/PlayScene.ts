// The level: runs the simulation at a fixed step, draws it, plays sounds, and settles results.
import Phaser from 'phaser';
import {
  BASIC, bossPrize, defaultKeys2, grantSpecial, loadoutOf, markPrized, pickBossUpgrade, pickHiddenUpgrade, pickRareUpgrade,
  SCRAP_RATE, settleLevel,
} from '../../core/progress';
import { coopClear, coopDeath, type CoopResult } from '../../core/coopScore';
import { bank, type Fall, levelGoldScale, scrapMult } from '../../core/hardcore';

/** Chance a level's portal is cursed (owner: 10%, rolled at every level start). */
const CURSE_CHANCE = 0.1;
import { createBattle } from '../../core/battle';
import { survivalKey } from '../../core/modes';
import { addScore, boardOf } from '../../core/scores';
import type { SurvivalDifficulty } from '../../core/survivalRules';
import { createSurvival } from '../../core/survival';
import { addPlayer, coopScale, createLevel, enemiesCleared, refreshLoadouts, step } from '../../core/sim';
import { type BasicUpgrade, LEVEL_COUNT, type LevelType, STEP } from '../../core/types';
import { type GameEvent, NO_INPUT, type Player, type World } from '../../core/world';
import type { OnlineMatch } from '../../net/online';
import type { RunResult } from '../../net/survival';
import type { LoopHandle, MusicId, SfxId } from '../../platform';
import { registerTheme } from '../art/textures';
import { CSS, T, TEMP_SPEED } from '../config';
import { PlayerInput } from '../input';
import { hex, toInt } from '../art/paint';
import { type BattleMatch, matchWinner, newMatch, newRun, nextRound, type SurvivalRun } from '../match';
import type { LocalPlayer } from '../party';
import { lookOf, wornSuit } from '../../core/skins';
import { TEAM_CSS } from './BattleSetupScene';
import { padsPressing } from '../pad';
import { dayOf } from '../format';
import { BOSS_DEATH_RECYCLED, BOSS_DEATH_SFX, BOSS_FX_SFX, bossMoveSound, ownOr } from '../bossSfx';
import { ctx } from '../services';
import { BASIC_NAMES } from '../strings';
import { SplitCam } from '../view/splitCam';
import { DEATH_SHOW } from '../view/bossDeath';
import { WorldView, wx, wy } from '../view/WorldView';
import { HudScene } from './HudScene';

export interface PlayData {
  level: number;
  /** Local co-op (owner): everyone at this PC, two or more; none = one player on every device. */
  players?: LocalPlayer[];
  /** A Battle match (owner): this round of it, instead of a campaign level. */
  battle?: BattleMatch;
  /** A Survival run (owner), instead of a campaign level. */
  survival?: SurvivalRun;
  /** The online match being played (ctx().net's): this round of it. */
  online?: boolean;
}

/** How a Survival run ended (the result card). */
export interface SurvivalResult {
  time: number;
  best: number;
  newBest: boolean;
  /** It counts on this PC's scoreboards (online: in it from the start). */
  kept: boolean;
  kills: number;
  drops: number;
  type: LevelType;
  escalating: boolean;
  difficulty: SurvivalDifficulty;
  coop: boolean;
  score: number;
  /** The best score on this level type's board now (this one, if it is the best). */
  top: number;
  /** Where it came on its level type's board and on the board of every type (null: not in the ten best). */
  typeRank: number | null;
  overallRank: number | null;
}

/** An upgrade given for good, or the scraps paid once everything is maxed. */
export type Prize = { id: BasicUpgrade; level: number } | { scraps: number };

export interface LevelResult {
  won: boolean;
  level: number;
  gold: number;
  bonus: number;
  penalty: number;
  cause: string;
  reward: string | null;
  /** What the void bots' reward gave: an upgrade, or scraps once everything is maxed (null: not picked up). */
  voidPrize: Prize | null;
  /** What a boss with no special to give dropped. */
  bossPrize: Prize | null;
  kills: number;
  time: number;
  firstClear: boolean;
  /** A hardcore death: the run is over, its scraps deposited for Cosmetics (core/hardcore.ts). */
  fall?: Fall | null;
  /** Co-op: a clear's score, or on a loss the deaths on the level so far (null: not co-op, or testing). */
  coop: CoopResult | { deaths: number } | null;
}

/** Special-level hazard sounds peak at 70% of their old loudness (owner). */
const HAZARD_MAX = 0.7;
/**
 * Playback rate of the asteroid whistle for 1x1, 2x2 and 3x3 rocks: lower for the bigger ones (owner, 2026-12-18),
 * and quick enough that the 2.5 s whistle is over by the time the rock lands, 1.7 s after its warning (owner,
 * 2026-12-19). Choice: the big ones a little lower still, each ending just before its rock lands.
 */
const ASTEROID_PITCH = [1.62, 1.54, 1.48] as const;
/** Each level type's track (owner, 2026-12-16: one per special type; Space Station levels keep musicLevel). */
const LEVEL_MUSIC: Readonly<Record<LevelType, MusicId>> = {
  regular: 'musicLevel', ice: 'musicIce', conveyor: 'musicConveyor', teleport: 'musicTeleport', quantum: 'musicQuantum',
  laser: 'musicLaser', water: 'musicWater', asteroid: 'musicAsteroid', train: 'musicTrain', toxic: 'musicToxic',
};

/** 1 within ~1.5 tiles, fading to silence at `range` tiles. */
function falloff(d: number, range = 8): number {
  if (!Number.isFinite(d)) return 0;
  const k = Math.max(0, Math.min(1, 1 - (d - 1.5) / (range - 1.5)));
  return k * k;
}

export class PlayScene extends Phaser.Scene {
  static readonly KEY = 'Play';
  world!: World;
  view!: WorldView;
  /** The Hydra's ram head's run sound, cut short when it smashes. */
  private bossRun: { stop(): void } | null = null;
  /** Player 1's input (the touch controls drive it too). */
  input2!: PlayerInput;
  /** Every local player's input, by player id. */
  inputs: PlayerInput[] = [];
  /** Local co-op: who plays (null: one player). */
  locals: LocalPlayer[] | null = null;
  /** Every cadet's suit colour (an index into the suit colours), by cadet. */
  colors: number[] = [0];
  /** Same-screen views (local co-op only; one player keeps the single camera). */
  split: SplitCam | null = null;
  /** Battle: the match this round is part of (null: the campaign), and whether sudden death was announced. */
  match: BattleMatch | null = null;
  private sdShown = false;
  /** Survival: the run this is (null otherwise). */
  run: SurvivalRun | null = null;
  /** Online: the match (its game runs in the session; this scene only shows it and gives it this PC's input). */
  online: OnlineMatch | null = null;
  /** Online: the round card is up (shown once its frame was certain). */
  private cardShown = false;
  /** Online Survival: whose cadets the view was made for (someone joining starts the screen over). */
  private crew = '';
  /** Online Survival: the teammate being watched while our own cadet is out of it. */
  private watching = 0;
  /** Online: resyncs already said on screen (the first is the one that let us in, said by the lobby). */
  private resyncShown = 0;
  /** Who plays each cadet on what, by player id (null: a bot, or the one player on every device). */
  private devices: (LocalPlayer | null)[] = [];
  level = 1;
  paused = false;
  /** Co-op: deaths on this level so far, earlier tries included (0: none in this one). */
  private coopDeaths = 0;
  private acc = 0;
  private camX = 0;
  /** The world was holding still (pauseT) last frame. */
  private wasStill = false;
  private settled = false;
  /** Progress for this level's outcome is saved (the moment of winning or dying), before the result card. */
  private committed = false;
  private result: LevelResult | null = null;
  private loops: LoopHandle[] = [];
  private beamLoop: LoopHandle | null = null;
  private beltLoop: LoopHandle | null = null;
  private trainLoop: LoopHandle | null = null;
  private beltCells: [number, number][] = [];
  /** The hidden upgrade found in this run (shown in the HUD). */
  foundUpgrade: BasicUpgrade | null = null;
  /** The special unlocked in this run (shown on the result card). */
  private rewardShown: string | null = null;
  private voidPrize: Prize | null = null;
  private bossPrize: Prize | null = null;
  /** Rev sounds still playing, by robot id (cut when the dash starts). */
  private revs = new Map<number, { stop(): void }>();
  private fuseLoopT = 0;
  /** The Void Reaper's black bombs laid so far: which of the bomb sounds is next. */
  private blackBombs = 0;
  hudHeight = 0;

  constructor() {
    super(PlayScene.KEY);
  }

  init(data: PlayData): void {
    this.level = Phaser.Math.Clamp(Math.floor(data.level ?? 1), 1, LEVEL_COUNT);
    this.online = data.online ? ctx().net?.match ?? null : null;
    this.cardShown = false;
    this.resyncShown = this.online?.resynced ?? 0;
    this.match = this.online ? this.online.match : data.battle ?? null;
    const net = this.online?.run;
    this.run = net ? { setup: net.setup, type: net.type, people: null, seed: net.seed } : data.survival ?? null;
    this.crew = this.crewKey();
    this.watching = 0;
    this.sdShown = false;
    // Same screen: the players given (co-op, Survival with friends), else the co-op party still playing the campaign.
    const party = this.match ? null : this.run ? this.run.people : data.players ?? ctx().party;
    this.locals = party && party.length > 1 ? party.map((l) => ({ ...l })) : null;
    this.lostPad = null;
    this.paused = false;
    this.coopDeaths = 0;
    this.acc = 0;
    this.settled = false;
    this.committed = false;
    this.result = null;
    this.loops = [];
    this.beamLoop = null;
    this.beltLoop = null;
    this.trainLoop = null;
    this.beltCells = [];
    this.revs.clear();
    this.foundUpgrade = null;
    this.rewardShown = null;
    this.voidPrize = null;
    this.bossPrize = null;
  }

  create(): void {
    const c = ctx();
    const prog = c.progress;
    if (this.online) this.world = this.online.world;
    else if (this.match) this.createBattle();
    else if (this.run) {
      const r = this.run;
      this.world = createSurvival({
        type: r.type, escalating: r.setup.hazards === 'escalating', players: this.locals?.length ?? 1, seed: r.seed, difficulty: r.setup.difficulty,
      });
    } else this.createCampaign();
    const m = this.match;
    registerTheme(this, this.world.info.type);
    this.cameras.main.setBackgroundColor('#050814');
    // Backdrop (parallax sky behind the arena).
    const sky = this.add.tileSprite(0, 0, 4096, 2048, `sky_${this.world.info.type}`).setOrigin(0.5).setScrollFactor(m ? 0 : 0.15).setDepth(-100);
    sky.setPosition(this.scale.width / 2, this.scale.height / 2);
    // Suits: Battle's seats, the same-screen party, or alone the one you wear from Cosmetics (owner, 2026-12-17).
    const online = this.online;
    this.colors = online ? online.seats.map((s) => s.color) : m ? m.seats.map((s) => s.color) : this.locals ? this.locals.map((l) => l.color) : [prog.skins.cadet];
    // Your flames and bombs from Cosmetics, on your cadet (the first person's: the save is theirs; online, your seat).
    const mine = this.online ? this.online.mySeat : m ? Math.max(0, m.seats.findIndex((s) => !s.bot)) : 0;
    const looks = this.colors.map((_, i) => (i === mine ? lookOf(prog) : null));
    this.view = m
      ? new WorldView(this, this.world, this.colors, {
        labels: m.seats.map((s) => s.label),
        ...(m.setup.teams ? { teamColors: m.seats.map((s) => toInt(hex(TEAM_CSS[s.team] ?? '#ffffff'))) } : {}),
        looks,
      })
      : new WorldView(this, this.world, this.colors, { ...(online ? { labels: online.seats.map((s) => s.label) } : {}), looks });
    this.split = this.locals ? new SplitCam(this, this.view, this.locals.length, T) : null;
    this.view.shakeEnabled = prog.settings.shake;
    // Who plays which cadet: co-op's party; Battle's people (bots play by themselves); else one player on everything.
    this.devices = m
      ? m.seats.map((s) => (s.device ? { device: s.device, color: s.color } : null))
      : this.locals ?? [null];
    const people = m ? m.seats.filter((s) => !s.bot).length : 1;
    this.inputs = online
      // Online: your keys and any controller play your seat; the others' inputs come over the network.
      ? online.seats.map((_, i) => (i === online.mySeat ? new PlayerInput(prog.settings.keys) : new PlayerInput(null, { pad: null })))
      : m
        ? m.seats.map((s, i) => (s.bot ? new PlayerInput(null, { pad: null }) : people > 1 && this.devices[i] ? this.inputFor(this.devices[i]!) : new PlayerInput(prog.settings.keys)))
        : this.locals ? this.locals.map((l) => this.inputFor(l)) : [new PlayerInput(prog.settings.keys)];
    // Online, watching this round (just in: a seat from the next one): your keys still open the menu.
    this.input2 = online && online.mySeat < 0 ? new PlayerInput(prog.settings.keys) : this.inputs[online ? online.mySeat : m ? Math.max(0, m.seats.findIndex((s) => !s.bot)) : 0]!;
    // Asleep while the Gear Shop is open: the pause key does nothing. Anyone's pause key pauses.
    for (const inp of new Set([...this.inputs, this.input2])) {
      inp.onPause = () => {
        if (this.scene.isActive()) this.togglePause();
      };
    }
    this.layoutCamera();
    this.camX = this.targetCamX(true);
    this.wasStill = false;
    this.applyCamera();
    if (this.split) this.applySplit(0, true);
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.cleanup());
    this.startSound();
    c.inPlay = !m && !this.run;
    this.scene.launch(HudScene.KEY, { play: this });
    this.scene.bringToTop(HudScene.KEY);
  }

  /** A Battle round: the arena, the cadets and the bots (core/battle.ts). */
  private createBattle(): void {
    const m = this.match!;
    const s = m.setup;
    this.world = createBattle({
      type: m.type, escalating: s.hazards === 'escalating', powerups: s.powerups, specials: s.specials, suddenDeath: s.suddenDeath,
      teams: s.teams, seats: m.seats.map((seat) => ({ bot: seat.bot, team: seat.team })), seed: m.seed,
    });
  }

  private createCampaign(): void {
    const c = ctx();
    const prog = c.progress;
    const load = loadoutOf(prog);
    if (TEMP_SPEED !== null) load.speed = TEMP_SPEED;
    this.world = createLevel(this.level, load);
    if (this.locals) {
      // Local co-op: everyone plays with this save's gear (choice: one PC, one save), and the robots get tougher.
      this.world.mode = 'coop';
      for (let i = 1; i < this.locals.length; i++) addPlayer(this.world, { ...load, specials: { ...load.specials }, cat: { ...load.cat } });
      coopScale(this.world);
    }
    // Easter egg (owner): about 1 level in 10, rolled fresh every time the level starts (not tied to the level),
    // the portal is cursed, boss levels included (owner). ?curse=1 forces it for testing.
    const forceCurse = c.debug && new URLSearchParams(location.search).get('curse') === '1';
    if (forceCurse || Math.random() < CURSE_CHANCE) {
      // 10 regular (walker) robots' worth, co-op's extra robot HP included (choice).
      const hp = Math.round(20 * this.world.info.hpScale * (this.world.hpMult ?? 1)) * 10;
      this.world.curse = { hp, maxHp: hp, warned: false, broken: false, spawnLeft: 0, spawnT: 0, rewarded: false };
    }
    // A boss whose special you already own drops extra scraps instead (owner).
    if (this.world.info.reward && prog.owned.includes(this.world.info.reward)) this.world.rewardOwned = true;
    // One without a special for you gives an upgrade (owner, 2026-12-29).
    const prize = this.world.info.boss ? bossPrize(prog, this.level, this.world.info.reward) : null;
    if (prize) this.world.bossPrize = prize;
    // Replaying a level you already cleared pays half (owner); hardcore pays 25% more from every scrap dropped (owner,
    // 2026-12-19): bricks, robots, bosses, the void bots.
    this.world.goldScale = levelGoldScale(prog, this.level);
    // The hidden upgrade is found once per level, ever (owner): on a replay its brick holds gold instead.
    if (prog.found.includes(this.level)) for (let i = 0; i < this.world.hidden.length; i++) if (this.world.hidden[i] === 3) this.world.hidden[i] = 1;
  }

  /** Music and the hazards' ambience. */
  private startSound(): void {
    const c = ctx();
    const info = this.world.info;
    // Boss levels play the level music until the boss comes on screen (owner), then the boss track.
    c.music(LEVEL_MUSIC[info.type]);
    // Back from the Gear Shop with the level kept (owner): its music again.
    this.events.on('wake', () => {
      const b = this.world.boss;
      ctx().music(b && b.awake && !b.dead ? Phaser.Utils.Array.GetRandom(['musicBoss', 'musicBoss2', 'musicBoss3'] as const) : LEVEL_MUSIC[info.type]);
    });
    // Hazard ambience is positional (owner): silent far away, louder as you approach, at most 70% of the old level.
    const belt = this.world.hazards.belt;
    if (belt) {
      for (let i = 0; i < belt.dirs.length; i++) if (belt.dirs[i]! >= 0) this.beltCells.push([i % this.world.W, Math.floor(i / this.world.W)]);
      this.beltLoop = c.services.audio.loop('conveyor', 0);
    }
    if (info.type === 'water') this.loops.push(c.services.audio.loop('bubbles', 0.5 * HAZARD_MAX));
    if (info.type === 'laser') this.beamLoop = c.services.audio.loop('beamHum', 0);
    if (info.type === 'train') this.trainLoop = c.services.audio.loop('trainPass', 0);
    for (const l of [this.beamLoop, this.beltLoop, this.trainLoop]) if (l) this.loops.push(l);
  }

  /**
   * A local player's input: their controller, or their key set (owner: two sets on one keyboard; a key in player 2's
   * set is player 2's when both play on the keyboard).
   */
  private inputFor(l: LocalPlayer): PlayerInput {
    const s = ctx().progress.settings;
    const keys2 = s.keys2 ?? defaultKeys2();
    if (l.device.kind === 'pad') return new PlayerInput(null, { pad: l.device.index });
    if (l.device.set === 2) return new PlayerInput(keys2, { pad: null });
    const shared = [...(this.locals ?? []), ...this.devices].some((o) => o?.device.kind === 'keys' && o.device.set === 2);
    return new PlayerInput(s.keys, { pad: null, ...(shared ? { exclude: new Set(Object.values(keys2).flat()) } : {}) });
  }

  private onResize(): void {
    this.layoutCamera();
  }

  layoutCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    this.hudHeight = Math.round(Math.max(44, Math.min(72, height * 0.085)));
    if (this.split) {
      this.split.layout(this.hudHeight);
      return;
    }
    cam.setViewport(0, this.hudHeight, width, height - this.hudHeight);
    // Battle: the whole arena on one screen (owner: no scrolling), so it may be shown a little smaller.
    const fit = (height - this.hudHeight) / this.view.heightPx;
    cam.setZoom(this.match ? Math.min(fit, width / this.view.widthPx) : fit);
  }

  /**
   * Where each cadet still playing is on the screen, in pixels (every camera it shows in: split screen too), and how
   * big a tile is there. The HUD fades a popup a cadet comes near (owner, 2026-12-23: the hidden upgrade's popup covered
   * the cadet at the top of the arena).
   */
  cadetsOnScreen(): { x: number; y: number; tile: number }[] {
    const out: { x: number; y: number; tile: number }[] = [];
    for (const p of this.world.players) {
      if (p.dead || p.won) continue;
      const x = wx(p.x);
      const y = wy(p.y);
      for (const cam of this.cameras.cameras) {
        const v = cam.worldView;
        if (x < v.x || x > v.right || y < v.y || y > v.bottom) continue;
        out.push({ x: cam.x + (x - v.x) * cam.zoom, y: cam.y + (y - v.y) * cam.zoom, tile: T * cam.zoom });
      }
    }
    return out;
  }

  /** Where a cadet is on the (one) screen, in pixels: off it too. */
  screenAt(p: { x: number; y: number }): { x: number; y: number } {
    const cam = this.cameras.main;
    const v = cam.worldView;
    return { x: cam.x + (wx(p.x) - v.x) * cam.zoom, y: cam.y + (wy(p.y) - v.y) * cam.zoom };
  }

  /** Online Survival: whose cadets there are, in a word. */
  private crewKey(): string {
    return this.online?.run ? this.online.seats.map((s) => `${s.color}${s.label}`).join('|') : '';
  }

  /**
   * The cadet the screen follows and listens from: the first; online in Survival, yours, or once it is out of it (it
   * never is while a teammate can still bring it back) or before you have one, a teammate who is up.
   */
  eyes(): number {
    if (!this.online?.run) return 0;
    const ps = this.world.players;
    const mine = ps[this.online.mySeat];
    if (mine && (!mine.dead || mine.downed || mine.deadT < 2)) return mine.id;
    const w = ps[this.watching];
    if (!w || w.dead) this.watching = ps.find((p) => !p.dead)?.id ?? this.watching;
    return Math.min(this.watching, ps.length - 1);
  }

  private viewWidth(): number {
    const cam = this.cameras.main;
    return cam.width / cam.zoom;
  }

  private targetCamX(snap = false): number {
    const vw = this.viewWidth();
    const wpx = this.view.widthPx;
    if (wpx <= vw) return wpx / 2;
    const px = this.view.playerPx(this.eyes()).x;
    void snap;
    return Phaser.Math.Clamp(px, vw / 2, wpx - vw / 2);
  }

  private applyCamera(): void {
    const cam = this.cameras.main;
    cam.centerOn(this.camX, this.view.heightPx / 2);
    const vw = this.viewWidth();
    this.world.viewX0 = (this.camX - vw / 2) / T - 0.5;
    this.world.viewX1 = (this.camX + vw / 2) / T - 0.5;
  }

  togglePause(force?: boolean): void {
    if (this.settled || this.committed) return;
    const next = force ?? !this.paused;
    if (next === this.paused) return;
    this.paused = next;
    for (const inp of this.inputs) {
      inp.enabled = !next;
      if (next) inp.clear();
    }
    (this.scene.get(HudScene.KEY) as HudScene | null)?.showPause(next);
  }

  /** Pause without the menu (intro cards). */
  hold(on: boolean): void {
    this.paused = on;
    for (const inp of this.inputs) {
      inp.enabled = !on;
      if (on) inp.clear();
    }
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000);
    // A player's controller unplugged: everything waits for it (owner). Online nothing can wait for one PC.
    const waiting = this.lostPad !== null && !this.online;
    if (this.online) {
      if (this.stepOnline(deltaMs)) return;
    } else if (!this.paused && !this.settled && !waiting) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 6) {
        this.acc -= STEP;
        steps++;
        step(this.world, this.inputs.map((i) => i.consume()));
        for (const ev of this.world.events) this.onEvent(ev);
        this.world.events.length = 0;
        // Save the outcome the instant it happens (owner: entering the portal counts as won, even if you quit
        // during the victory animation).
        const ps = this.world.players;
        if (!this.match && !this.run && !this.committed && (ps.some((q) => q.won) || ps.every((q) => q.dead))) this.commitResult();
        if (this.world.status !== 'play') break;
      }
      if (this.world.status !== 'play') this.settle();
    }
    // Back from the spirit realm (owner, 2026-12-29): the whole picture freezes with the world, the camera on the cadet
    // at once; the first frame still puts everything back in its place.
    const still = !!this.world.pauseT;
    this.view.update((this.paused && !this.online) || waiting || (still && this.wasStill) ? 0 : dt);
    const back = still && !this.wasStill;
    if (back) this.camX = this.targetCamX(true);
    this.wasStill = still;
    if (this.split) this.applySplit(dt, back);
    else {
      this.camX += (this.targetCamX() - this.camX) * Math.min(1, dt * 7);
      this.applyCamera();
    }
    this.ambient(dt);
    if (!this.online) this.watchPads();
  }

  /**
   * Online: the hub plays the frames due (rolling back when a late input says so) with this PC's input for its seat,
   * and this scene shows what happened. Round cards come up once they are certain; a new round is a new world, so
   * the scene starts over with it. True when the scene is leaving.
   */
  private stepOnline(deltaMs: number): boolean {
    const om = this.online!;
    const hub = ctx().net;
    const hud = this.scene.get(HudScene.KEY) as HudScene | null;
    if (!hub || hub.match !== om) {
      this.leaveOnline('lobby');
      return true;
    }
    const mine = om.mySeat;
    const r = hub.tick(deltaMs, (seat) => (seat === mine && mine >= 0 ? this.input2.consume() : NO_INPUT));
    if (mine < 0) this.input2.consume();
    for (const ev of r?.events ?? []) this.onEvent(ev);
    // What happened to whom: said on screen (owner, 2026-12-18: nobody is replaced for a dropped connection).
    for (const n of om.takeNews()) {
      for (const id of n.away) {
        const seat = om.session.seatOf(id);
        const cadet = seat >= 0 && !!this.world.players[seat] && !this.world.players[seat]!.bot;
        hud?.toastPublic(`${om.nameOf(id)} LOST CONNECTION: THEIR ${cadet ? 'CADET' : 'SEAT'} WAITS FOR THEM`, CSS.gold);
      }
      for (const id of n.back) hud?.toastPublic(`${om.nameOf(id)} IS BACK`, CSS.lime);
      const run = om.mode === 'survival';
      for (const id of n.left) hud?.toastPublic(`${om.nameOf(id)} LEFT${run ? '' : om.ranked ? ': LAST PLACE' : ': A BOT PLAYS FOR THEM'}`, CSS.dim);
      for (const id of n.joined) hud?.toastPublic(`${om.nameOf(id)} JOINED${run ? ' THE RUN' : ': PLAYS FROM THE NEXT ROUND'}`, CSS.cyan);
    }
    if (om.resynced > this.resyncShown) {
      // Our connection dropped and came back (or we just came in): the match as it is now.
      if (this.resyncShown > 0) hud?.toastPublic('RECONNECTED: BACK IN THE MATCH', CSS.lime);
      this.resyncShown = om.resynced;
    }
    // Cadets a late input moved: drawn gliding over to where they really are.
    for (const m of r?.moved ?? []) this.view.nudge(m.seat, m.dx, m.dy);
    if (om.world !== this.world || this.crewKey() !== this.crew) {
      this.scene.stop(HudScene.KEY);
      this.scene.restart({ level: 1, online: true } satisfies PlayData);
      return true;
    }
    const over = om.result;
    if (over && !this.cardShown) {
      this.cardShown = true;
      this.survivalOver(over, om.fromStart);
    }
    const card = om.card;
    if (card && !this.cardShown) {
      this.cardShown = true;
      if (card.champion !== null) ctx().music('musicMenu');
      hud?.showRound(card.next, card.winner, card.champion, true);
    } else if (!over && !card && this.cardShown && om.game.state.phase === 'play') {
      // A player's drop played the end of the round again, and it came out otherwise: the card goes.
      this.cardShown = false;
      hud?.showRound(null, null, null, true);
    }
    hud?.netStatus(om, r?.stalled ?? false);
    // Cadets waiting for their players' PCs to be heard again: tagged.
    const away = om.stats().away;
    this.view.away = new Set(away.map((id) => om.session.seatOf(id)).filter((s) => s >= 0 && !!this.world.players[s] && !this.world.players[s]!.bot));
    if (om.session.ended && !om.over) {
      hud?.toastPublic('DISCONNECTED FROM THE MATCH', CSS.red);
      this.leaveOnline('lobby');
      return true;
    }
    return false;
  }

  /** Ranked, over: straight on to looking for the next match. */
  nextRanked(): void {
    const mode = this.online?.mode ?? 'battle';
    ctx().net?.close();
    ctx().net = null;
    ctx().music('musicMenu');
    this.scene.stop(HudScene.KEY);
    this.scene.start('Online', { mode, again: true });
  }

  /** Online: out of the match, back to the lobby (the others play on, a bot in this seat), or out of online play. */
  leaveOnline(to: 'lobby' | 'menu'): void {
    const hub = ctx().net;
    const mode = this.online?.mode ?? 'battle';
    if (hub) {
      // A ranked lobby is for its one match.
      if (to === 'menu' || this.online?.ranked) {
        hub.close();
        ctx().net = null;
      } else hub.endMatch();
    }
    ctx().music('musicMenu');
    this.scene.stop(HudScene.KEY);
    if (to === 'menu') this.scene.start('Title');
    else this.scene.start('Online', { mode });
  }

  /**
   * Same screen: the views follow the cadets (gone ones, dead or through the portal, no longer count; a downed one
   * still does), and robots wake in whatever any view shows.
   */
  private applySplit(dt: number, snap = false): void {
    const s = this.split;
    if (!s) return;
    s.update(this.world.players.map((p) => ((p.dead && !p.downed) || p.won ? null : wx(p.x))), dt, snap);
    const spans = s.spans().map(([a, b]): [number, number] => [a / T - 0.5, b / T - 0.5]);
    this.world.viewSpans = spans;
    this.world.viewX0 = Math.min(...spans.map((v) => v[0]));
    this.world.viewX1 = Math.max(...spans.map((v) => v[1]));
    this.camX = s.middle();
  }

  /**
   * A player's controller unplugged (owner: it pauses until that controller, or any free one, presses A). The new
   * controller then belongs to that player.
   */
  private lostPad: number | null = null;
  private watchPads(): void {
    const devs = this.devices;
    if (!devs.some((d) => d) || this.settled || this.committed) return;
    const pads = padsPressing();
    if (this.lostPad === null) {
      const i = devs.findIndex((l) => l?.device.kind === 'pad' && !pads.some((p) => p.index === (l.device as { index: number }).index));
      if (i < 0) return;
      this.lostPad = i;
      for (const inp of this.inputs) inp.clear();
      (this.scene.get(HudScene.KEY) as HudScene | null)?.padLost(i, devs[i]!.color, this.match?.seats[i]?.label);
      return;
    }
    const owned = new Set(devs.flatMap((l, k) => (l?.device.kind === 'pad' && k !== this.lostPad ? [l.device.index] : [])));
    const pick = pads.find((p) => p.a && !owned.has(p.index));
    if (!pick) return;
    const i = this.lostPad;
    this.lostPad = null;
    devs[i] = { ...devs[i]!, device: { kind: 'pad', index: pick.index } };
    if (this.locals?.[i]) this.locals[i] = devs[i]!;
    if (this.match?.seats[i]) this.match.seats[i]!.device = devs[i]!.device;
    this.inputs[i]?.destroy();
    const inp = this.inputFor(devs[i]!);
    inp.onPause = () => {
      if (this.scene.isActive()) this.togglePause();
    };
    this.inputs[i] = inp;
    if (i === 0) this.input2 = inp;
    if (this.paused) inp.enabled = false;
    (this.scene.get(HudScene.KEY) as HudScene | null)?.padLost(null, 0);
  }

  /** The cadet still up that is nearest by `dist` (the first cadet when nobody is). */
  private closest(dist: (p: Player) => number): Player {
    // Teammates may be across the arena, on screens of their own: only what is near yours is heard.
    if (this.online?.run) return this.world.players[this.eyes()] ?? this.world.player;
    let best = this.world.player;
    let bd = Infinity;
    for (const p of this.world.players) {
      if (p.dead || p.won) continue;
      const d = dist(p);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /** Keys were rebound in Settings: every keyboard player picks up their set again (and who owns which key). */
  refreshKeys(): void {
    if (!this.devices.some((d) => d)) {
      this.input2.setKeys(ctx().progress.settings.keys);
      return;
    }
    this.devices.forEach((l, i) => {
      if (!l || l.device.kind !== 'keys') return;
      this.inputs[i]?.destroy();
      const inp = this.inputFor(l);
      inp.onPause = () => {
        if (this.scene.isActive()) this.togglePause();
      };
      inp.enabled = !this.paused;
      this.inputs[i] = inp;
      if (i === 0) this.input2 = inp;
    });
  }

  /** How far a point is from the nearest cadet still up (sounds are heard from there). */
  private ear(dist: (p: Player) => number): number {
    return dist(this.closest(dist));
  }

  private ambient(dt: number): void {
    const w = this.world;
    if (this.beamLoop) {
      // Hum louder near beams.
      let near = 0;
      for (const b of w.hazards.beams) {
        const d = this.ear((p) => (b.y0 === b.y1 ? Math.abs(p.y - b.y0) + Math.max(0, Math.min(b.x0, b.x1) - p.x, p.x - Math.max(b.x0, b.x1)) : Math.abs(p.x - b.x0) + Math.max(0, Math.min(b.y0, b.y1) - p.y, p.y - Math.max(b.y0, b.y1))));
        near = Math.max(near, 1 - Math.min(1, d / 5));
      }
      this.beamLoop.setVolume(this.paused ? 0 : near * HAZARD_MAX);
    }
    if (this.beltLoop) {
      let d = Infinity;
      for (const [x, y] of this.beltCells) d = Math.min(d, this.ear((p) => Math.hypot(x - p.x, y - p.y)));
      this.beltLoop.setVolume(this.paused ? 0 : falloff(d) * 0.6 * HAZARD_MAX);
    }
    if (this.trainLoop) {
      // Rumble on repeat while any train is moving; follows the nearest car (owner: until the train has passed).
      let d = Infinity;
      for (const t of w.hazards.trains?.list ?? []) {
        if (t.warn > 0) continue;
        const x0 = t.x - 0.5;
        const x1 = t.x + t.length - 0.5;
        d = Math.min(d, this.ear((p) => Math.hypot(Math.max(0, x0 - p.x, p.x - x1), t.row - p.y)));
      }
      this.trainLoop.setVolume(this.paused ? 0 : falloff(d, 10) * HAZARD_MAX);
    }
    this.fuseLoopT -= dt;
  }

  /** A sound from a point in the arena: only heard nearby, louder as the cadet gets closer. */
  private sfxAt(id: SfxId, vol: number, x: number, y: number, range = 8, rate?: number): { stop(): void } | null {
    const k = falloff(this.ear((p) => Math.hypot(x - p.x, y - p.y)), range);
    return k > 0.02 ? this.sfx(id, vol * k, x, rate) : null;
  }

  private robotAt(id: number): { x: number; y: number } | null {
    const r = this.world.robots.find((q) => q.id === id);
    return r ? { x: r.x, y: r.y } : null;
  }

  private sfx(id: SfxId, vol = 1, x?: number, rate?: number, variant?: number): { stop(): void } | null {
    const half = this.split ? this.split.span()[1] / 2 - this.split.span()[0] / 2 : this.viewWidth() / 2;
    const pan = x === undefined ? undefined : Phaser.Math.Clamp((wx(x) - this.camX) / Math.max(1, half), -1, 1) * 0.6;
    return ctx().sfx(id, { vol, ...(pan === undefined ? {} : { pan }), ...(rate === undefined ? {} : { rate }), ...(variant === undefined ? {} : { variant }) });
  }

  private onEvent(ev: GameEvent): void {
    // The hidden upgrade's type is settled the moment it is revealed, so its icon shows on the floor (owner).
    if (ev.e === 'reveal' && ev.what === 'upgrade') {
      const pk = this.world.pickups.find((q) => q.kind === 'upgrade' && q.x === ev.x && q.y === ev.y);
      const id = pickHiddenUpgrade(ctx().progress, Math.random());
      if (pk && id) pk.upgrade = id;
    }
    this.view.handle(ev);
    const hud = this.scene.get(HudScene.KEY) as HudScene | null;
    hud?.onEvent(ev);
    switch (ev.e) {
      case 'bomb':
        // The Void Reaper's black bombs lay with the cadet's own bomb sounds in turn (owner, 2026-12-23), under their own.
        if (ev.kind === 'boss' && this.world.boss?.kind === 'reaper') this.sfx('bombPlace', 1, ev.x, undefined, this.blackBombs++);
        else this.sfx('bombPlace', 1, ev.x);
        if (this.fuseLoopT <= 0) {
          this.sfx('fuse', 0.6, ev.x);
          this.fuseLoopT = 0.6;
        }
        break;
      case 'explode':
        // An Echo Bomb's second burst: the blast again, softer and a little higher, like an echo (choice).
        if (ev.echo) this.sfx('explode', 0.55, ev.x, 1.18);
        else this.sfx(ev.golden || ev.size > 14 ? 'explodeBig' : 'explode', 1, ev.x);
        break;
      case 'brick':
        this.sfx('brickBreak', 0.7, ev.x);
        break;
      case 'gold':
        this.sfx('gold', 0.8, ev.x);
        break;
      case 'reveal':
        if (ev.what === 'portal') this.sfx('portalReveal', 1, ev.x);
        break;
      case 'portalOpen':
        this.sfx('portalOpen');
        break;
      case 'robotHurt':
        this.sfx('robotHurt', 0.8, ev.x);
        break;
      case 'robotDie':
        this.revs.get(ev.id)?.stop();
        this.revs.delete(ev.id);
        this.sfx('robotDeath', 0.9, ev.x);
        break;
      case 'robotAttack': {
        // The swing, every time an attack starts (owner); the clank only when it lands.
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('robotSwing', 0.8, r.x, r.y);
        break;
      }
      case 'robotHit':
        this.sfx('robotAttack', 0.9);
        break;
      case 'playerHurt':
        this.sfx('playerHurt');
        break;
      case 'playerDie':
        this.deathSound(ev.kind);
        // Kept at once: restarting or quitting doesn't take a death back (co-op's scores).
        if (this.world.mode === 'coop' && !this.committed) {
          this.coopDeaths = coopDeath(ctx().progress, this.level);
          ctx().commit();
        }
        // The music stops when nobody is left playing.
        if (!this.world.players.some((q) => !q.dead)) ctx().music(null);
        break;
      case 'playerDown':
        // Down, not out (co-op): the hit, then it powers down.
        ctx().sfx('playerDeathShutdown', { vol: 0.6, rate: 1.15 });
        break;
      case 'playerRevive':
        this.sfx('powerup', 0.9, ev.x);
        this.sfx('portalReveal', 0.5, ev.x);
        break;
      // Battle.
      case 'power':
        this.sfx(ev.power === 'curse' ? 'phantomPhase' : 'powerup', ev.power === 'curse' ? 0.9 : 0.75, ev.x);
        break;
      case 'powerBurn':
        this.sfx('brickBreak', 0.35, ev.x);
        break;
      case 'wallWarn':
        // The first block of sudden death: a warning everyone hears.
        if (!this.sdShown) {
          this.sdShown = true;
          this.sfx('bossRoar', 0.5);
          (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('SUDDEN DEATH!', CSS.red);
        }
        break;
      case 'wallDrop':
        this.sfx('bossStomp', 0.22, ev.x, 1.25);
        break;
      case 'roundOver':
        this.sfx(ev.winner === null ? 'levelLose' : 'levelWin', 0.8);
        break;
      case 'kick':
        this.sfx('kick', 1, ev.x);
        break;
      case 'bump':
        this.sfx('bombBump', 0.7, ev.x);
        break;
      case 'laserCharge': {
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('laserCharge', 0.8, r.x, r.y, 11);
        break;
      }
      case 'oxygenRefill':
        // A person's tank (a bot breathing in Battle makes no sound).
        if (!this.world.players[ev.pid]?.bot) this.sfx('bubbles', 0.9);
        break;
      case 'hookAim': {
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('robotSwing', 0.7, r.x, r.y, 11);
        break;
      }
      case 'hookFire': {
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('chargerDash', 0.45, r.x, r.y, 11);
        break;
      }
      case 'hooked': {
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('robotAttack', 0.9, r.x, r.y, 11);
        break;
      }
      case 'laserFire': {
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('laserFire', 1, r.x, r.y, 11);
        break;
      }
      case 'rev': {
        const r = this.robotAt(ev.id);
        const h = r ? this.sfxAt('chargerRev', 0.9, r.x, r.y, 11) : null;
        if (h) this.revs.set(ev.id, h);
        break;
      }
      case 'dash': {
        // The rev is cut the instant the dash starts (owner), then the dash sound.
        this.revs.get(ev.id)?.stop();
        this.revs.delete(ev.id);
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('chargerDash', 1, r.x, r.y, 11);
        break;
      }
      case 'phase': {
        // Phantoms phase constantly: only audible close by.
        const r = this.robotAt(ev.id);
        if (r) this.sfxAt('phantomPhase', 0.5, r.x, r.y, 5);
        break;
      }
      case 'rewardTaken': {
        // The boss's special: unlocked and saved at once; the level still ends through the portal (owner).
        const c = ctx();
        const id = this.world.info.reward;
        if (id && !c.progress.owned.includes(id)) {
          grantSpecial(c.progress, id);
          markPrized(c.progress, this.level);
          c.commit();
          this.rewardShown = id;
        }
        this.sfx('powerup');
        // Robots still about: say so instead of sending you off to the portal (owner).
        (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic(
          enemiesCleared(this.world) ? 'SPECIAL UNLOCKED! NOW FIND THE PORTAL' : 'SPECIAL UNLOCKED! CLEAR THE REMAINING BOTS', CSS.gold);
        break;
      }
      case 'upgrade':
        this.grantUpgrade(ev.upgrade ?? null, ev.boss ? 'boss' : ev.bonus ? 'void' : 'level');
        break;
      case 'curseWarn':
        // Owner: a warning that something bad will happen, without saying what.
        this.sfx('bossRoar', 0.55);
        for (const cam of this.cameras.cameras) cam.shake(500, 0.006);
        (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('THE PORTAL IS CLOSE TO BEING DESTROYED...', CSS.red);
        break;
      case 'curseBreak':
        this.sfx('bossRoar');
        this.sfx('explodeBig');
        for (const cam of this.cameras.cameras) cam.shake(900, 0.012);
        (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('SOMETHING IS COMING THROUGH!', CSS.red);
        break;
      case 'voidSpawn':
        this.sfx('teleport', 0.8, ev.x);
        break;
      case 'curseReward': {
        const pk = this.world.pickups.find((q) => q.kind === 'upgrade' && q.wins);
        const id = pickRareUpgrade(ctx().progress, Math.random());
        if (pk && id) pk.upgrade = id;
        (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('THE LAST ONE DROPPED SOMETHING...', CSS.gold);
        break;
      }
      case 'remote':
        this.sfx('remoteClick');
        break;
      case 'ghost':
        // Wall Passer: into a brick.
        if (ev.on) this.sfx('wallPass', 0.55, this.world.players[ev.pid ?? 0]?.x);
        break;
      case 'teleport':
        this.sfx('teleport', HAZARD_MAX);
        break;
      case 'quantum':
        if (ev.solid) {
          const q = this.world.hazards.quantum;
          const W = this.world.W;
          let d = Infinity;
          if (q) for (let i = 0; i < q.group.length; i++) if (q.group[i] === ev.group) d = Math.min(d, this.ear((p) => Math.hypot((i % W) - p.x, Math.floor(i / W) - p.y)));
          this.sfx('quantum', 0.7 * HAZARD_MAX * falloff(d));
        }
        break;
      case 'asteroidWarn':
        // The bigger the rock, the lower its whistle (owner, 2026-12-18; choice: about 3 and 6 semitones down for the
        // 2x2 and 3x3 rocks), with a little variation so no two sound quite alike.
        // (The variation only ever speeds it up, so it never outlasts the fall.)
        this.sfxAt('asteroidWarn', 0.6 * HAZARD_MAX, ev.x, ev.y, 8, ASTEROID_PITCH[ev.size - 1]! * (1 + Math.random() * 0.04));
        break;
      case 'grow': {
        // Escalating hazards (grow.ts): a shimmer as something new is on its way, then its own sound as it lands.
        if (ev.warn) this.sfxAt('portalReveal', 0.5 * HAZARD_MAX, ev.x, ev.y, 14);
        else {
          const land: Record<string, [SfxId, number]> = {
            blackIce: ['wallPass', 0.6], quantum: ['quantum', 0.8], beam: ['laserFire', 0.6], pads: ['teleport', 0.7],
            toxic: ['bubbles', 0.8], track: ['brickBreak', 1],
          };
          const [id, vol] = land[ev.kind] ?? ['portalReveal', 0.5];
          this.sfxAt(id, vol * HAZARD_MAX, ev.x, ev.y, 14);
        }
        break;
      }
      case 'impact':
        // Asteroids and the Meteor Caller's meteors hit the ground with the Golden Flame's blast (owner, 2026-12-16).
        if (ev.style === 'asteroid') this.sfxAt('explodeBig', HAZARD_MAX, ev.x, ev.y, 12);
        else if (ev.style === 'meteor') this.sfx('explodeBig', 1, ev.x);
        else if (ev.style === 'stomp') this.sfx('bossStomp');
        else if (ev.style === 'beam') this.sfx('laserFire', 0.9);
        // A thrown bomb lands with a soft thump (choice: the kick's; the bomb makes its own laying sound).
        else if (ev.style === 'lob') this.sfx('kick', 0.45, ev.x);
        else this.sfx('explode', 0.5, ev.x);
        break;
      case 'trainWarn':
        this.sfxAt('trainWarn', 0.8 * HAZARD_MAX, this.closest((p) => Math.abs(p.y - ev.row)).x, ev.row, 10);
        break;
      case 'trainGo':
        break;
      case 'toxic':
        this.sfx('toxic', 0.6 * HAZARD_MAX);
        break;
      case 'slime':
        this.sfx('slime', 0.4);
        break;
      case 'oxygenLow':
        if (!this.world.players[ev.pid]?.bot) this.sfx('oxygenAlarm', 0.8 * HAZARD_MAX);
        break;
      case 'bossWake':
        // One of three boss tracks, at random each fight (owner).
        ctx().music(Phaser.Utils.Array.GetRandom(['musicBoss', 'musicBoss2', 'musicBoss3'] as const));
        this.sfx('bossRoar');
        break;
      case 'bossEnrage':
        this.sfx('bossRoar');
        break;
      case 'bossCharge':
        this.sfx('laserCharge', 0.9);
        break;
      case 'bossShot':
        this.sfx('bossShot', 0.8);
        break;
      case 'bossFx': {
        // The redesigned bosses' moves (owner, 2026-12-18), voiced from the game's own sounds, pitched to their size,
        // until the owner picks each move its own (bossSfx.ts, owner 2026-12-19).
        const kind = this.world.boss?.kind;
        const s = bossMoveSound(kind, ev.what, BOSS_FX_SFX[ev.what], (id) => ctx().hasSfx(id));
        // Heard as loud wherever the cadet is (owner, 2026-12-20: boss sounds don't fade with distance), still panned.
        // The Locomotor's tracks: its sound once for each track laid, half a second apart (owner).
        const times = ev.what === 'tracks' ? Math.max(1, (this.world.hazards.growth ?? []).filter((g) => g.kind === 'track' && !g.done).length) : 1;
        for (let k = 0; k < times && s; k++) {
          if (k === 0) {
            const h = this.sfx(s.id, s.vol, ev.x, s.rate);
            // The Hydra's ram head: its run's sound ends as it smashes (owner, 2026-12-20).
            if (kind === 'hydra' && ev.what === 'charge') this.bossRun = h;
          } else this.time.delayedCall(k * 500, () => this.sfx(s.id, s.vol, ev.x, s.rate));
        }
        if (kind === 'hydra' && ev.what === 'smash') {
          this.bossRun?.stop();
          this.bossRun = null;
        }
        // The biggest meteor's call roars too, while it borrows the asteroid whistle (its own sound stands alone).
        if (ev.what === 'big3' && s && s.id === BOSS_FX_SFX.big3?.[0]) this.sfx('bossRoar', 0.7);
        break;
      }
      case 'bossDie': {
        // Its death's beats (bossDeath.ts): the blow, blasts crackling on, three big ones, the final one.
        // Each its own sound once the owner has picked it (bossSfx.ts), until then the blasts it borrowed.
        const has = (id: SfxId) => ctx().hasSfx(id);
        const R = BOSS_DEATH_RECYCLED;
        const blow = ownOr(BOSS_DEATH_SFX.blow, R.blow[0], undefined, has);
        this.sfx(blow.id, R.blow[1], ev.x, blow.rate);
        for (let k = 0; k < 9; k++) {
          this.time.delayedCall(250 + k * 290 + Math.random() * 120, () => {
            const pop = ownOr(BOSS_DEATH_SFX.crackle, R.crackle[0], R.crackle[2] - 0.2 + Math.random() * 0.4, has);
            this.sfx(pop.id, R.crackle[1] - 0.12 + k * 0.03, ev.x, pop.rate);
          });
        }
        for (const at of DEATH_SHOW.big) {
          this.time.delayedCall(at * 1000, () => {
            const big = ownOr(BOSS_DEATH_SFX.blast, R.blast[0], R.blast[2], has);
            this.sfx(big.id, R.blast[1], ev.x, big.rate);
          });
        }
        this.time.delayedCall(DEATH_SHOW.end * 1000, () => this.sfx('bossDeath'));
        // The boss track ends with it; the level's own music comes back (owner).
        ctx().music(LEVEL_MUSIC[this.world.info.type]);
        if (robotsAliveNow(this.world)) (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('BOSS DOWN! CLEAR THE REMAINING BOTS', CSS.gold);
        break;
      }
      case 'summon':
        this.sfx('teleport', 0.5, ev.x);
        break;
      case 'bossUpgrade': {
        const pk = this.world.pickups.find((q) => q.boss);
        const id = pickBossUpgrade(ctx().progress, Math.random());
        if (pk && id) pk.upgrade = id;
        this.sfx('portalReveal');
        break;
      }
      case 'special':
        this.sfx('portalReveal');
        break;
      case 'win':
        this.sfx('levelWin');
        ctx().music(null);
        break;
      case 'step':
        this.sfx('footstep', 0.6);
        break;
      default:
        break;
    }
  }

  /** Bank gold, unlock, save; then the HUD shows the result card. */
  private settle(): void {
    if (this.settled) return;
    this.settled = true;
    if (this.match) {
      this.roundOver();
      return;
    }
    if (this.run) {
      this.survivalOver();
      return;
    }
    if (!this.committed) this.commitResult();
    if (this.result) (this.scene.get(HudScene.KEY) as HudScene | null)?.showResult(this.result);
  }

  private commitResult(): void {
    if (this.committed) return;
    this.committed = true;
    const c = ctx();
    const p = c.progress;
    const w = this.world;
    const won = w.players.some((q) => q.won);
    // Banking, the clear, a softcore death's penalty or a hardcore run's end (core/progress.ts settleLevel).
    const pay = settleLevel(p, this.level, won, w.roundGold);
    const { firstClear, bonus, penalty } = pay;
    let reward: string | null = null;
    if (won) {
      if (w.info.reward && w.rewardTaken && this.rewardShown) {
        reward = this.rewardShown;
      } else if (w.info.reward && w.rewardTaken) {
        const had = p.owned.includes(w.info.reward);
        grantSpecial(p, w.info.reward);
        if (!had) reward = w.info.reward;
      }
    }
    if (won && w.info.boss) markPrized(p, this.level);
    const coop = w.mode !== 'coop' ? null
      : won ? coopClear(p, this.level, { time: w.time, players: w.players.length, date: dayOf(new Date()) })
        : this.coopDeaths > 0 ? { deaths: this.coopDeaths } : null;
    c.commit();
    c.inPlay = false;
    const result: LevelResult = {
      won, level: this.level, gold: w.roundGold, bonus, penalty, cause: (w.players.find((q) => q.dead) ?? w.player).deathCause, reward,
      voidPrize: won ? this.voidPrize : null, bossPrize: won ? this.bossPrize : null, kills: w.kills,
      time: w.time, firstClear, fall: pay.fall, coop,
    };
    this.result = result;
  }

  /**
   * Death sounds by kind (owner). Hits: one of three at random, the old pack (two heavy crashes, then the bright clink
   * repeating as the parts scatter), or one of the two playerDeathCrash clips. Power-down: one of three. Own fire:
   * playerDeathBurn, played exactly as picked (owner: "it's perfect").
   */
  private deathSound(kind: 'burn' | 'kinetic' | 'shutdown'): void {
    const c = ctx();
    if (kind === 'shutdown') {
      c.sfx('playerDeathShutdown', { vol: 0.9 });
      return;
    }
    if (kind === 'burn') {
      c.sfx('playerDeathBurn', { vol: 0.9, rate: 1 });
      return;
    }
    const pick = Math.floor(Math.random() * 3);
    if (pick > 0) {
      c.sfx('playerDeathCrash', { vol: 0.9, variant: pick - 1 });
      return;
    }
    for (const v of [1, 2]) c.sfx('playerDeath', { vol: 0.85, variant: v });
    [0.5, 0.72, 0.98, 1.3].forEach((t, k) => this.time.delayedCall(t * 1000, () => c.sfx('playerDeath', { vol: 0.8 - k * 0.15, variant: 0, rate: 0.95 + Math.random() * 0.15 })));
  }

  restart(level = this.level): void {
    if (this.match) {
      this.rematch();
      return;
    }
    if (this.run) {
      this.scene.stop(HudScene.KEY);
      this.scene.restart({ level: 1, survival: newRun(this.run.setup, this.run.people?.map((l) => ({ ...l })) ?? null) } satisfies PlayData);
      return;
    }
    this.scene.stop(HudScene.KEY);
    this.scene.restart({ level, ...(this.locals ? { players: this.locals } : {}) });
  }

  /**
   * Survival: everyone is out. The time is kept if it's the best on this PC (per level type, solo or co-op), and the
   * score goes on the level type's scoreboard if it is one of the ten best there (owner, 2026-12-17: scores.ts).
   */
  private survivalOver(net: RunResult | null = null, keep = true): void {
    const c = ctx();
    const w = this.world;
    const s = c.progress.modes.survival;
    const type = this.run!.type;
    const coop = w.players.length > 1;
    const key = survivalKey(type, w.players.length);
    const best = s.best?.[key] ?? 0;
    // The time the last cadet went out (not counting its death playing out).
    const time = net?.time ?? Math.max(...w.players.map((p) => w.time - p.deadT));
    const newBest = keep && time > best;
    if (newBest) s.best = { ...(s.best ?? {}), [key]: Math.round(time * 10) / 10 };
    const score = net?.score ?? w.survival?.score ?? 0;
    const kills = net?.kills ?? w.kills;
    const escalating = Number.isFinite(w.survival?.peak ?? Infinity);
    const boards = (s.scores ??= {});
    const difficulty = w.survival?.difficulty ?? 'normal';
    // One who joined a run already on sees its score, but only a whole run goes on their scoreboard (choice).
    const ranks = !keep ? { typeRank: null, overallRank: null } : addScore(boards, type, {
      score, time: Math.round(time * 10) / 10, kills, escalating, difficulty, players: w.players.length, date: dayOf(new Date()),
    });
    c.commit();
    c.music('musicMenu');
    (this.scene.get(HudScene.KEY) as HudScene | null)?.showSurvival({
      time, best: Math.max(best, time), newBest, kept: keep, kills, drops: net?.drops ?? w.survival?.drops ?? 0, type, escalating, difficulty, coop, score,
      top: Math.max(score, boardOf(boards, type, coop)[0]?.score ?? 0), ...ranks,
    });
  }

  /** Battle: the round is over; the card shows who won it, then the next round (or the match is won). */
  private roundOver(): void {
    const m = this.match!;
    const winner = this.world.battle?.winner ?? null;
    const next = nextRound(m, winner);
    const champion = matchWinner(next);
    if (champion !== null) ctx().music('musicMenu');
    (this.scene.get(HudScene.KEY) as HudScene | null)?.showRound(next, winner, champion);
  }

  /** Battle: on to the next round of the match. */
  nextBattleRound(next: BattleMatch): void {
    this.scene.stop(HudScene.KEY);
    this.scene.restart({ level: 1, battle: next } satisfies PlayData);
  }

  /** Battle: the same players and setup again, from round 1. */
  rematch(): void {
    const m = this.match;
    if (!m) return;
    const people = m.seats.flatMap((s) => (s.device ? [s.device] : []));
    this.nextBattleRound(newMatch(m.setup, people.length ? people : null, undefined, wornSuit(ctx().progress)));
  }

  /**
   * The level's hidden upgrade (owner): +1 level of a basic upgrade, permanent as if bought in the Gear Shop, saved
   * at once and applied to this run straight away. Everything maxed: a pile of gold instead.
   */
  private grantUpgrade(chosen: BasicUpgrade | null, from: 'level' | 'void' | 'boss' = 'level'): void {
    const c = ctx();
    const p = c.progress;
    const w = this.world;
    // The void bots' reward and a boss's are extra: they don't use up the level's hidden upgrade.
    if (from === 'boss') markPrized(p, this.level);
    if (from === 'level' && !p.found.includes(this.level)) p.found.push(this.level);
    const id = chosen && p.basic[chosen] < BASIC[chosen].max ? chosen
      : from === 'boss' ? pickBossUpgrade(p, Math.random()) : pickHiddenUpgrade(p, Math.random());
    const hud = this.scene.get(HudScene.KEY) as HudScene | null;
    if (id) {
      p.basic[id]++;
      if (from === 'level') this.foundUpgrade = id;
      else this[from === 'boss' ? 'bossPrize' : 'voidPrize'] = { id, level: p.basic[id] };
      // Every cadet gets it (owner), at once.
      const fresh = loadoutOf(p);
      if (TEMP_SPEED !== null) fresh.speed = TEMP_SPEED;
      refreshLoadouts(w, fresh);
      hud?.upgradeToast(`+1 ${BASIC_NAMES[id].toUpperCase()}!`, id);
    } else {
      const gold = Math.round((100 + this.level * 12) * SCRAP_RATE * scrapMult(p));
      bank(p, gold);
      if (from !== 'level') this[from === 'boss' ? 'bossPrize' : 'voidPrize'] = { scraps: gold };
      hud?.upgradeToast(`+${gold} SCRAPS!`, null);
    }
    c.commit();
    this.sfx('powerup');
  }

  /** Debug: win now. */
  debugWin(): void {
    const w = this.world;
    for (const r of w.robots) r.state = 'dying';
    if (w.boss) {
      w.boss.dead = true;
      w.boss.looted = true;
    }
    w.player.won = true;
    w.player.wonT = 99;
    w.rewardTaken = !!w.info.reward;
    void enemiesCleared;
  }

  private cleanup(): void {
    for (const inp of new Set([...this.inputs, this.input2])) inp?.destroy();
    this.inputs = [];
    for (const l of this.loops) l.stop();
    this.loops = [];
    this.scale.off('resize', this.onResize, this);
    ctx().inPlay = false;
  }
}

function robotsAliveNow(w: { robots: { state: string }[] }): boolean {
  return w.robots.some((r) => r.state !== 'dying');
}
