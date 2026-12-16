// The level: runs the simulation at a fixed step, draws it, plays sounds, and settles results.
import Phaser from 'phaser';
import { BASIC, completionGold, deathPenalty, frontier, grantSpecial, loadoutOf, pickHiddenUpgrade, pickRareUpgrade } from '../../core/progress';

/** Chance a level's portal is cursed (owner: 10%, rolled at every level start). */
const CURSE_CHANCE = 0.1;
import { createLevel, enemiesCleared, step } from '../../core/sim';
import { type BasicUpgrade, LEVEL_COUNT, type LevelType, STEP } from '../../core/types';
import type { GameEvent, World } from '../../core/world';
import type { LoopHandle, MusicId, SfxId } from '../../platform';
import { registerTheme } from '../art/textures';
import { CSS, T, TEMP_SPEED } from '../config';
import { PlayerInput } from '../input';
import { ctx } from '../services';
import { BASIC_NAMES } from '../strings';
import { WorldView, wx } from '../view/WorldView';
import { HudScene } from './HudScene';

export interface PlayData {
  level: number;
}

export interface LevelResult {
  won: boolean;
  level: number;
  gold: number;
  bonus: number;
  penalty: number;
  cause: string;
  reward: string | null;
  kills: number;
  time: number;
  firstClear: boolean;
}

/** Special-level hazard sounds peak at 70% of their old loudness (owner). */
const HAZARD_MAX = 0.7;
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
  input2!: PlayerInput;
  level = 1;
  paused = false;
  private acc = 0;
  private camX = 0;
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
  /** Rev sounds still playing, by robot id (cut when the dash starts). */
  private revs = new Map<number, { stop(): void }>();
  private fuseLoopT = 0;
  hudHeight = 0;

  constructor() {
    super(PlayScene.KEY);
  }

  init(data: PlayData): void {
    this.level = Phaser.Math.Clamp(Math.floor(data.level ?? 1), 1, LEVEL_COUNT);
    this.paused = false;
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
  }

  create(): void {
    const c = ctx();
    const prog = c.progress;
    const load = loadoutOf(prog);
    if (TEMP_SPEED !== null) load.speed = TEMP_SPEED;
    this.world = createLevel(this.level, load);
    // Easter egg (owner): about 1 level in 10, rolled fresh every time the level starts (not tied to the level),
    // the portal is cursed, boss levels included (owner). ?curse=1 forces it for testing.
    const forceCurse = c.debug && new URLSearchParams(location.search).get('curse') === '1';
    if (forceCurse || Math.random() < CURSE_CHANCE) {
      const hp = Math.round(20 * this.world.info.hpScale) * 10; // 10 regular (walker) robots' worth
      this.world.curse = { hp, maxHp: hp, warned: false, broken: false, spawnLeft: 0, spawnT: 0, rewarded: false };
    }
    // A boss whose special you already own drops extra scraps instead (owner).
    if (this.world.info.reward && prog.owned.includes(this.world.info.reward)) this.world.rewardOwned = true;
    // Replaying a level you already cleared pays half (owner).
    if (prog.cleared.includes(this.level)) this.world.goldScale = 0.5;
    // The hidden upgrade is found once per level, ever (owner): on a replay its brick holds gold instead.
    if (prog.found.includes(this.level)) for (let i = 0; i < this.world.hidden.length; i++) if (this.world.hidden[i] === 3) this.world.hidden[i] = 1;
    registerTheme(this, this.world.info.type);
    this.cameras.main.setBackgroundColor('#050814');
    // Backdrop (parallax sky behind the arena).
    const sky = this.add.tileSprite(0, 0, 4096, 2048, `sky_${this.world.info.type}`).setOrigin(0.5).setScrollFactor(0.15).setDepth(-100);
    sky.setPosition(this.scale.width / 2, this.scale.height / 2);
    this.view = new WorldView(this, this.world);
    this.view.shakeEnabled = prog.settings.shake;
    this.input2 = new PlayerInput(prog.settings.keys);
    // Asleep while the Gear Shop is open: the pause key does nothing.
    this.input2.onPause = () => {
      if (this.scene.isActive()) this.togglePause();
    };
    this.layoutCamera();
    this.camX = this.targetCamX(true);
    this.applyCamera();
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.cleanup());

    // Music and ambience.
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

    c.inPlay = true;
    this.scene.launch(HudScene.KEY, { play: this });
    this.scene.bringToTop(HudScene.KEY);
  }

  private onResize(): void {
    this.layoutCamera();
  }

  layoutCamera(): void {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    this.hudHeight = Math.round(Math.max(44, Math.min(72, height * 0.085)));
    cam.setViewport(0, this.hudHeight, width, height - this.hudHeight);
    cam.setZoom((height - this.hudHeight) / this.view.heightPx);
  }

  private viewWidth(): number {
    const cam = this.cameras.main;
    return cam.width / cam.zoom;
  }

  private targetCamX(snap = false): number {
    const vw = this.viewWidth();
    const wpx = this.view.widthPx;
    if (wpx <= vw) return wpx / 2;
    const px = this.view.playerPx().x;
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
    this.input2.enabled = !next;
    if (next) this.input2.clear();
    (this.scene.get(HudScene.KEY) as HudScene | null)?.showPause(next);
  }

  /** Pause without the menu (intro cards). */
  hold(on: boolean): void {
    this.paused = on;
    this.input2.enabled = !on;
    if (on) this.input2.clear();
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000);
    if (!this.paused && !this.settled) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= STEP && steps < 6) {
        this.acc -= STEP;
        steps++;
        step(this.world, this.input2.consume());
        for (const ev of this.world.events) this.onEvent(ev);
        this.world.events.length = 0;
        // Save the outcome the instant it happens (owner: entering the portal counts as won, even if you quit
        // during the victory animation).
        if (!this.committed && (this.world.player.won || this.world.player.dead)) this.commitResult();
        if (this.world.status !== 'play') break;
      }
      if (this.world.status !== 'play') this.settle();
    }
    this.view.update(this.paused ? 0 : dt);
    this.camX += (this.targetCamX() - this.camX) * Math.min(1, dt * 7);
    this.applyCamera();
    this.ambient(dt);
  }

  private ambient(dt: number): void {
    const w = this.world;
    if (this.beamLoop) {
      // Hum louder near beams.
      const p = w.player;
      let near = 0;
      for (const b of w.hazards.beams) {
        const d = b.y0 === b.y1 ? Math.abs(p.y - b.y0) + Math.max(0, Math.min(b.x0, b.x1) - p.x, p.x - Math.max(b.x0, b.x1)) : Math.abs(p.x - b.x0) + Math.max(0, Math.min(b.y0, b.y1) - p.y, p.y - Math.max(b.y0, b.y1));
        near = Math.max(near, 1 - Math.min(1, d / 5));
      }
      this.beamLoop.setVolume(this.paused ? 0 : near * HAZARD_MAX);
    }
    if (this.beltLoop) {
      let d = Infinity;
      for (const [x, y] of this.beltCells) d = Math.min(d, Math.hypot(x - w.player.x, y - w.player.y));
      this.beltLoop.setVolume(this.paused ? 0 : falloff(d) * 0.6 * HAZARD_MAX);
    }
    if (this.trainLoop) {
      // Rumble on repeat while any train is moving; follows the nearest car (owner: until the train has passed).
      let d = Infinity;
      for (const t of w.hazards.trains?.list ?? []) {
        if (t.warn > 0) continue;
        const x0 = t.x - 0.5;
        const x1 = t.x + t.length - 0.5;
        const dx = Math.max(0, x0 - w.player.x, w.player.x - x1);
        d = Math.min(d, Math.hypot(dx, t.row - w.player.y));
      }
      this.trainLoop.setVolume(this.paused ? 0 : falloff(d, 10) * HAZARD_MAX);
    }
    this.fuseLoopT -= dt;
  }

  /** A sound from a point in the arena: only heard nearby, louder as the cadet gets closer. */
  private sfxAt(id: SfxId, vol: number, x: number, y: number, range = 8): { stop(): void } | null {
    const k = falloff(Math.hypot(x - this.world.player.x, y - this.world.player.y), range);
    return k > 0.02 ? this.sfx(id, vol * k, x) : null;
  }

  private robotAt(id: number): { x: number; y: number } | null {
    const r = this.world.robots.find((q) => q.id === id);
    return r ? { x: r.x, y: r.y } : null;
  }

  private sfx(id: SfxId, vol = 1, x?: number, rate?: number): { stop(): void } | null {
    const pan = x === undefined ? undefined : Phaser.Math.Clamp((wx(x) - this.camX) / (this.viewWidth() / 2), -1, 1) * 0.6;
    return ctx().sfx(id, { vol, ...(pan === undefined ? {} : { pan }), ...(rate === undefined ? {} : { rate }) });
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
        this.sfx('bombPlace', 1, ev.x);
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
        ctx().music(null);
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
        this.sfx('bubbles', 0.9);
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
        this.grantUpgrade(ev.upgrade ?? null, !!ev.bonus);
        break;
      case 'curseWarn':
        // Owner: a warning that something bad will happen, without saying what.
        this.sfx('bossRoar', 0.55);
        this.cameras.main.shake(500, 0.006);
        (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('THE PORTAL IS CLOSE TO BEING DESTROYED...', CSS.red);
        break;
      case 'curseBreak':
        this.sfx('bossRoar');
        this.sfx('explodeBig');
        this.cameras.main.shake(900, 0.012);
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
        this.sfx('wallPass', ev.on ? 1 : 0.6);
        break;
      case 'teleport':
        this.sfx('teleport', HAZARD_MAX);
        break;
      case 'quantum':
        if (ev.solid) {
          const q = this.world.hazards.quantum;
          const p = this.world.player;
          let d = Infinity;
          if (q) for (let i = 0; i < q.group.length; i++) if (q.group[i] === ev.group) d = Math.min(d, Math.hypot((i % this.world.W) - p.x, Math.floor(i / this.world.W) - p.y));
          this.sfx('quantum', 0.7 * HAZARD_MAX * falloff(d));
        }
        break;
      case 'asteroidWarn':
        this.sfxAt('asteroidWarn', 0.6 * HAZARD_MAX, ev.x, ev.y);
        break;
      case 'impact':
        // Asteroids and the Meteor Caller's meteors hit the ground with the Golden Flame's blast (owner, 2026-12-16).
        if (ev.style === 'asteroid') this.sfxAt('explodeBig', HAZARD_MAX, ev.x, ev.y, 12);
        else if (ev.style === 'meteor') this.sfx('explodeBig', 1, ev.x);
        else if (ev.style === 'stomp') this.sfx('bossStomp');
        else if (ev.style === 'beam') this.sfx('laserFire', 0.9);
        else this.sfx('explode', 0.5, ev.x);
        break;
      case 'trainWarn':
        this.sfxAt('trainWarn', 0.8 * HAZARD_MAX, this.world.player.x, ev.row, 10);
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
        this.sfx('oxygenAlarm', 0.8 * HAZARD_MAX);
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
      case 'bossDie':
        this.sfx('bossDeath');
        if (robotsAliveNow(this.world)) (this.scene.get(HudScene.KEY) as HudScene | null)?.toastPublic('BOSS DOWN! CLEAR THE REMAINING BOTS', CSS.gold);
        break;
      case 'summon':
        this.sfx('teleport', 0.5, ev.x);
        break;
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
    if (!this.committed) this.commitResult();
    if (this.result) (this.scene.get(HudScene.KEY) as HudScene | null)?.showResult(this.result);
  }

  private commitResult(): void {
    if (this.committed) return;
    this.committed = true;
    const c = ctx();
    const p = c.progress;
    const w = this.world;
    const won = w.player.won;
    const firstClear = won && !p.cleared.includes(this.level);
    let bonus = 0;
    let penalty = 0;
    let reward: string | null = null;
    if (won) {
      bonus = completionGold(this.level, firstClear);
      if (!firstClear) bonus = Math.round(bonus * 0.5);
      p.gold += w.roundGold + bonus;
      if (firstClear) p.cleared.push(this.level);
      p.unlocked = frontier(p.cleared);
      if (w.info.reward && w.rewardTaken && this.rewardShown) {
        reward = this.rewardShown;
      } else if (w.info.reward && w.rewardTaken) {
        const had = p.owned.includes(w.info.reward);
        grantSpecial(p, w.info.reward);
        if (!had) reward = w.info.reward;
      }
    } else {
      penalty = deathPenalty(p.gold);
      p.gold -= penalty;
      p.deaths++;
    }
    c.commit();
    c.inPlay = false;
    const result: LevelResult = {
      won, level: this.level, gold: w.roundGold, bonus, penalty, cause: w.player.deathCause, reward, kills: w.kills,
      time: w.time, firstClear,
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
    this.scene.stop(HudScene.KEY);
    this.scene.restart({ level });
  }

  /**
   * The level's hidden upgrade (owner): +1 level of a basic upgrade, permanent as if bought in the Gear Shop, saved
   * at once and applied to this run straight away. Everything maxed: a pile of gold instead.
   */
  private grantUpgrade(chosen: BasicUpgrade | null, bonus = false): void {
    const c = ctx();
    const p = c.progress;
    const w = this.world;
    // The void bots' reward is extra: it doesn't use up the level's hidden upgrade.
    if (!bonus && !p.found.includes(this.level)) p.found.push(this.level);
    const id = chosen && p.basic[chosen] < BASIC[chosen].max ? chosen : pickHiddenUpgrade(p, Math.random());
    const hud = this.scene.get(HudScene.KEY) as HudScene | null;
    if (id) {
      p.basic[id]++;
      if (!bonus) this.foundUpgrade = id;
      const before = w.load.maxHp;
      w.load = { ...loadoutOf(p), specials: w.load.specials, cat: w.load.cat };
      if (TEMP_SPEED !== null) w.load.speed = TEMP_SPEED;
      const gain = w.load.maxHp - before;
      w.player.maxHp += gain;
      w.player.hp += gain;
      hud?.upgradeToast(`+1 ${BASIC_NAMES[id].toUpperCase()}!`, id);
    } else {
      const gold = 100 + this.level * 12;
      p.gold += gold;
      hud?.upgradeToast(`+${gold} SCRAPS!`, null);
    }
    c.commit();
    this.sfx('powerup');
  }

  /** Debug: win now. */
  debugWin(): void {
    const w = this.world;
    for (const r of w.robots) r.state = 'dying';
    if (w.boss) w.boss.dead = true;
    w.player.won = true;
    w.player.wonT = 99;
    w.rewardTaken = !!w.info.reward;
    void enemiesCleared;
  }

  private cleanup(): void {
    this.input2?.destroy();
    for (const l of this.loops) l.stop();
    this.loops = [];
    this.scale.off('resize', this.onResize, this);
    ctx().inPlay = false;
  }
}

function robotsAliveNow(w: { robots: { state: string }[] }): boolean {
  return w.robots.some((r) => r.state !== 'dying');
}
