// HUD over the play scene: status bar, boss/oxygen bars, touch controls, intro cards, pause and result cards.
import Phaser from 'phaser';
import { bossName } from '../../core/levels';
import { BASIC, CATEGORY_NAMES, SPECIALS } from '../../core/progress';
import { cosmeticScraps, isHardcore } from '../../core/hardcore';
import { inAirAt, OXYGEN_WARN, oxygenOf } from '../../core/hazards';
import { robotsAlive } from '../../core/robots';
import { hasSpecial, LEVEL_COUNT, SPECIAL_CATEGORY, type Dir, type LevelType, type RobotKind, type SpecialId } from '../../core/types';
import type { GameEvent } from '../../core/world';
import { CSS, UI } from '../config';
import { actionPrompt, keyLabel } from '../input';
import { inputDevice, NavLayer } from '../nav';
import { ctx } from '../services';
import { BASIC_NAMES, BOSS_TAUNTS, BOSS_TIPS, ROBOT_INTRO, ROBOT_NAMES, TIPS, TYPE_INTRO, TYPE_NAMES } from '../strings';
import { BLEED_OUT } from '../../core/coop';
import { type BattleMatch, seatSide, sideName } from '../match';
import { TEAM_CSS, TEAM_NAMES } from './BattleSetupScene';
import { CADET_COLORS, PLAYER_TINTS } from '../art/cadet';
import { hex, toInt } from '../art/paint';
import { bar, type Button, button, clockOf, dimmer, drawPanel, formatGold, formatScore, text } from '../ui';
import { boardOf } from '../../core/scores';
import { DIFFICULTY_SCORE, ESCALATING_SCORE } from '../../core/survivalRules';
import { boardName, DIFFICULTY_NAMES, type ScoresData } from './ScoresScene';
import { RobotRig } from '../view/rigs';
import type { LevelResult, PlayScene, SurvivalResult } from './PlayScene';
import type { OnlineMatch } from '../../net/online';
import { tierOf } from '../../net/rating';

/** Something drawn whose on-screen box can be read (a text, a container). */
type Bounded = { getBounds(): Phaser.Geom.Rectangle };

export class HudScene extends Phaser.Scene {
  static readonly KEY = 'Hud';
  private play!: PlayScene;
  private g!: Phaser.GameObjects.Graphics;
  private hpText!: Phaser.GameObjects.Text;
  private goldText!: Phaser.GameObjects.Text;
  private levelText!: Phaser.GameObjects.Text;
  /** HARDCORE under the level number in a hardcore campaign level (owner, 2026-12-19). */
  private hcTag: Phaser.GameObjects.Text | null = null;
  private robotText!: Phaser.GameObjects.Text;
  private bossText!: Phaser.GameObjects.Text;
  private oxyText!: Phaser.GameObjects.Text;
  /** Survival: the run's score, in the top bar. */
  private scoreText!: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private portalIcon!: Phaser.GameObjects.Image;
  /** This level's hidden upgrade: dim until found, then lit (with its icon when found this run). */
  private upIcon!: Phaser.GameObjects.Image;
  /** The hidden upgrade drawn like its pickup (gold orb + icon), with a check badge once collected. */
  private upBadge!: Phaser.GameObjects.Image;
  private upKey = '';
  private robotIcon!: Phaser.GameObjects.Image;
  private overlay: Phaser.GameObjects.Container | null = null;
  private pauseBtn!: ReturnType<typeof button>;
  // Touch.
  private touch = false;
  private stickId: number | null = null;
  private stickBase = new Phaser.Math.Vector2();
  private stickPos = new Phaser.Math.Vector2();
  private stickG!: Phaser.GameObjects.Graphics;
  private btns: { zone: Phaser.GameObjects.Zone; x: number; y: number; r: number; kind: 'bomb' | 'special'; icon: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }[] = [];
  private btnG!: Phaser.GameObjects.Graphics;
  private bossShownAt = -1;
  private hpShown = 1;
  /** Same screen: each player's tag and HP in the top bar, the views' labels, and the unplugged-controller card. */
  private cells: { tag: Phaser.GameObjects.Text; shown: number }[] = [];
  private viewTags: Phaser.GameObjects.Text[] = [];
  private padCard: Phaser.GameObjects.Container | null = null;

  constructor() {
    super(HudScene.KEY);
  }

  init(data: { play: PlayScene }): void {
    this.play = data.play;
    this.overlay = null;
    this.cells = [];
    this.viewTags = [];
    this.padCard = null;
    // The scene object outlives a restart, its texts don't.
    this.battleCells = [];
    this.battleClock = null;
    this.hpIcon = null;
    this.goldImg = null;
    this.upKey = '';
    this.stickId = null;
    this.btns = [];
    this.bossShownAt = -1;
    // Online: the connection line, the waiting and watching notes, the round card's countdown, the opening count
    // (new each round).
    this.countCard = null;
    this.mateTags = [];
    this.netText = null;
    this.waitText = null;
    this.watchText = null;
    this.roundNote = null;
    this.netShown = '';
    this.stalledFor = 0;
  }

  create(): void {
    this.touch = ctx().touch;
    this.input.addPointer(2);
    this.g = this.add.graphics();
    this.stickG = this.add.graphics();
    this.btnG = this.add.graphics();
    this.hpText = text(this, 0, 0, '', 18);
    this.goldText = text(this, 0, 0, '', 20, CSS.gold);
    this.levelText = text(this, 0, 0, '', 22, CSS.ink, { title: true }).setOrigin(0.5, 0.5);
    this.hcTag = null;
    this.robotText = text(this, 0, 0, '', 20);
    this.bossText = text(this, 0, 0, '', 18, CSS.ink).setOrigin(0.5);
    this.oxyText = text(this, 0, 0, '', 16, CSS.cyan).setOrigin(0.5);
    this.scoreText = text(this, 0, 0, '', 19, CSS.gold, { title: true }).setOrigin(0, 0.5).setVisible(false);
    this.hintText = text(this, 0, 0, '', 15, CSS.dim).setOrigin(1, 1);
    this.portalIcon = this.add.image(0, 0, 'icon_portal');
    this.upIcon = this.add.image(0, 0, 'pw_hidden');
    this.upBadge = this.add.image(0, 0, 'icon_check').setVisible(false);
    this.robotIcon = this.add.image(0, 0, 'icon_robot');
    this.pauseBtn = button(this, 0, 0, 52, 44, '', () => this.play.togglePause(), { icon: 'icon_pause', iconScale: 0.7 });
    if (this.touch) this.buildTouch();
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));
    this.setupTouchInput();
    this.introSequence();
  }

  private layout(): void {
    const { width } = this.scale;
    const h = this.play.hudHeight;
    const pad = Math.max(10, ctx().services.readSafeArea().left);
    this.hpText.setPosition(pad + 42, h / 2 - 11);
    this.goldText.setPosition(pad + 42 + Math.min(260, width * 0.2) + 60, h / 2 - 12);
    this.portalIcon.setPosition(width * 0.5 + 150, h / 2).setScale(0.55);
    this.levelText.setPosition(width / 2, h / 2);
    this.robotIcon.setPosition(width * 0.5 + 200, h / 2).setScale(0.55);
    this.robotText.setPosition(width * 0.5 + 220, h / 2 - 12);
    this.pauseBtn.root.setPosition(width - 36 - Math.max(0, ctx().services.readSafeArea().right), h / 2);
    this.hintText.setPosition(width - 14, this.scale.height - 10);
    this.layoutTouch();
  }

  // ---- Intro: level banner, new-type and new-robot cards ----

  private introSequence(): void {
    const c = ctx();
    const info = this.play.world.info;
    if (this.play.match) {
      this.battleIntro();
      return;
    }
    if (this.play.run) {
      this.survivalIntro();
      return;
    }
    const cards: (() => void)[] = [];
    const seen = c.progress.seen;
    if (c.debug && new URLSearchParams(location.search).get('nointro') === '1') return;
    // Explain a special type the first time the player meets it, whichever level that is (owner).
    if (info.type !== 'regular' && !seen.includes(`type:${info.type}`)) cards.push(() => this.typeCard(info.type));
    if (info.newRobot && !seen.includes(`robot:${info.newRobot}`)) cards.push(() => this.robotCard(info.newRobot!));
    if (info.level === 1 && !seen.includes('howto')) cards.unshift(() => this.howToCard());
    const next = () => {
      const card = cards.shift();
      if (card) {
        this.play.hold(true);
        this.pendingNext = next;
        card();
      } else {
        this.pendingNext = null;
        this.banner();
      }
    };
    next();
  }

  private pendingNext: (() => void) | null = null;

  private closeCard(seenKey: string): void {
    const c = ctx();
    if (seenKey && !c.progress.seen.includes(seenKey)) {
      c.progress.seen.push(seenKey);
      c.commit();
    }
    this.overlay?.destroy();
    this.overlay = null;
    const n = this.pendingNext;
    if (n) n();
  }

  /** A modal card with an OK-style button (Enter, Space, A or B also close it). `seenKey` '' = shown every time. */
  private card(title: string, body: string, color: number, art: (cont: Phaser.GameObjects.Container, x: number, y: number) => void, seenKey: string, okLabel = 'GOT IT'): void {
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0);
    cont.add(dimmer(this, 0.72));
    const pw = Math.min(620, width - 40);
    const ph = Math.min(380, height - 40);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, color, 22);
    cont.add(g);
    NavLayer.modal(this, cont, { back: () => this.closeCard(seenKey), armMs: 350 });
    const compact = ph < 340;
    cont.add(text(this, width / 2, py + 34, title, compact ? 26 : 30, CSS.ink, { title: true }).setOrigin(0.5));
    // Body sits just above the button; the art is centred in whatever space is left and shrunk to fit.
    const bh = compact ? 44 : 50;
    const btnY = py + ph - bh / 2 - 12;
    const bodyText = text(this, width / 2, btnY - bh / 2 - 10, body, compact ? 16 : 19, CSS.dim, { style: { align: 'center', wordWrap: { width: pw - 60 } } }).setOrigin(0.5, 1);
    cont.add(bodyText);
    const artTop = py + 60;
    const artBottom = bodyText.y - bodyText.height - 8;
    const artC = this.add.container(width / 2, (artTop + artBottom) / 2);
    art(artC, 0, 0);
    artC.setScale(Phaser.Math.Clamp((artBottom - artTop) / 150, 0.5, 1));
    cont.add(artC);
    const b = button(this, width / 2, btnY, 200, bh, okLabel, () => this.closeCard(seenKey));
    cont.add(b.root);
    this.overlay = cont;
  }

  private howToCard(): void {
    const k = ctx().progress.settings.keys;
    const goal = 'Blast every robot, then find the portal hidden under a brick!';
    const body = inputDevice() === 'pad'
      ? `Move with the left stick or the D-pad. A lays a bomb. ${goal}`
      : this.touch
        ? `Drag on the left side to move. Tap the bomb button to lay a bomb. ${goal}`
        : `Move with ${keyLabel(k.up?.[0] ?? 'ArrowUp')}${keyLabel(k.left?.[0] ?? '')}${keyLabel(k.down?.[0] ?? '')}${keyLabel(k.right?.[0] ?? '')} or WASD. ${keyLabel(k.bomb?.[0] ?? 'Space')} lays a bomb. ${goal}`;
    this.card('MISSION BRIEFING', body, UI.cyan, (cont, x, y) => {
      cont.add(this.add.image(x - 60, y, 'icon_bombBtn').setScale(1.5));
      cont.add(this.add.image(x + 60, y, 'icon_portal').setScale(1.5));
    }, 'howto');
  }

  private typeCard(type: LevelType): void {
    this.card(`NEW: ${TYPE_NAMES[type].toUpperCase()}`, TYPE_INTRO[type], UI.magenta, (cont, x, y) => {
      cont.add(this.add.image(x, y, `floor_${type}_a1`).setScale(1.2));
      cont.add(this.add.image(x - 110, y + 20, `wall_${type}_0`).setScale(0.9));
      cont.add(this.add.image(x + 110, y + 20, `crate_${type}`).setScale(0.9));
    }, `type:${type}`);
  }

  private robotCard(kind: RobotKind): void {
    this.card(`NEW ENEMY: ${ROBOT_NAMES[kind].toUpperCase()}`, ROBOT_INTRO[kind], UI.gold, (cont, x, y) => {
      const rig = new RobotRig(this, kind);
      rig.root.setPosition(x, y + 50).setScale(1.5);
      const fake = { kind, x: 0, y: 0, tx: 0, ty: 0, dir: 2 as Dir, state: 'walk', anim: 0, awake: true, alert: 1, flash: 0, slowed: 0, timer: 0, id: 1 } as unknown as Parameters<RobotRig['update']>[0];
      const ev = this.time.addEvent({ delay: 16, loop: true, callback: () => { fake.anim += 0.016; rig.update(fake, this.time.now / 1000, false, { x: 0, y: 1 }); } });
      cont.add(rig.root);
      cont.once('destroy', () => ev.remove());
    }, `robot:${kind}`);
  }

  /**
   * Level start (owner: tips in a dialog the player has to confirm, so nobody misses them): level, type, a tip and
   * a legend of which blocks break. OK / Space / Enter starts the level.
   */
  private banner(): void {
    const info = this.play.world.info;
    this.play.hold(true);
    const title = info.boss ? `BOSS LEVEL ${info.level}` : `LEVEL ${info.level}`;
    // A boss level: the few things to know about its boss instead of a tip (owner, 2026-12-20: shown when the fight
    // started, nobody could read them while fighting it).
    const boss = this.play.world.boss;
    const tips = boss ? BOSS_TIPS[boss.kind] : undefined;
    const body = tips?.length
      ? `${TYPE_NAMES[info.type]}. KNOW YOUR ENEMY: ${boss!.name.toUpperCase()}
${tips.join('\n')}`
      : `${TYPE_NAMES[info.type]}
TIP: ${TIPS[(info.level - 1) % TIPS.length]!}`;
    this.pendingNext = () => this.go();
    this.card(title, body, info.boss ? UI.red : UI.cyan, (cont, x, y) => {
      const type = info.type;
      cont.add(this.add.image(x - 95, y + 30, `wall_${type}_0`).setOrigin(0.5, 1).setScale(0.85));
      cont.add(this.add.image(x + 95, y + 30, `crate_${type}`).setOrigin(0.5, 1).setScale(0.85));
      cont.add(text(this, x - 95, y + 52, 'SOLID', 17, CSS.dim).setOrigin(0.5));
      cont.add(text(this, x + 95, y + 52, 'BREAKABLE', 17, CSS.gold).setOrigin(0.5));
    }, '', 'OK');
  }

  private go(): void {
    this.pendingNext = null;
    const { width, height } = this.scale;
    const go = text(this, width / 2, height * 0.42, 'GO!', 72, CSS.lime, { title: true }).setOrigin(0.5).setScale(0.4);
    this.tweens.add({ targets: go, scale: 1.3, alpha: 0, duration: 600, ease: 'Cubic.easeOut', onComplete: () => go.destroy() });
    this.play.hold(false);
  }

  // ---- Events ----

  onEvent(ev: GameEvent): void {
    if (ev.e === 'bossWake') this.bossBanner(ev.name);
    if (ev.e === 'portalOpen' && this.play.world.portal.revealed) this.toast('PORTAL OPEN!', CSS.cyan);
    else if (ev.e === 'portalOpen') this.toast('ALL CLEAR! FIND THE PORTAL', CSS.cyan);
    if (ev.e === 'reveal' && ev.what === 'upgrade') this.toast('HIDDEN UPGRADE FOUND! GRAB IT!', CSS.gold);
    if (ev.e === 'reveal' && ev.what === 'portal') this.toast(this.play.world.portal.open ? 'PORTAL FOUND!' : 'PORTAL FOUND (LOCKED)', CSS.cyan);
    if (ev.e === 'bossEnrage') this.toast(`${this.play.world.boss?.name.toUpperCase() ?? 'BOSS'} IS ENRAGED!`, CSS.red);
    // Wall Passer ending: the ring beside the cadet blinks instead (owner: no text).
    // Once per tank on its way down, and only a person's (a bot's would be noise).
    if (ev.e === 'oxygenLow' && !this.play.world.players[ev.pid]?.bot) {
      const tag = this.personTag(ev.pid);
      const air = this.play.world.hazards.water?.pockets?.length ? ' FIND AN AIR BUBBLE' : '';
      this.toast(`${tag ? `${tag}: ` : ''}OXYGEN LOW!${air}`, CSS.red);
    }
    if (ev.e === 'bossUpgrade') this.toast('UPGRADE DROPPED! GRAB IT!', CSS.gold);
    if (ev.e === 'special') this.toast('SPECIAL DROPPED! GRAB IT!', CSS.gold);
  }

  /**
   * Big gold banner for the hidden upgrade (permanent, like a Gear Shop purchase). Everything maxed, it pays scraps
   * instead (`id` null): no "permanent upgrade" line then (owner, 2026-12-17).
   */
  upgradeToast(label: string, id: string | null): void {
    const { width, height } = this.scale;
    const cont = this.add.container(width / 2, height * 0.36).setScale(0.4).setAlpha(0);
    if (id) cont.add(this.add.image(0, -62, `pw_${id}`).setScale(0.66));
    const t = text(this, 0, 0, label, Math.min(44, width * 0.05), CSS.gold, { title: true }).setOrigin(0.5);
    t.setStroke('#0b0f2a', 9);
    cont.add(t);
    if (id) cont.add(text(this, 0, 40, 'PERMANENT UPGRADE', 18, CSS.ink).setOrigin(0.5));
    // A found fuse doesn't change your bombs by itself (owner, 2026-12-29): it says where to.
    if (id === 'fuse') cont.add(text(this, 0, 64, 'Set your fuse in the Gear Shop', 16, CSS.cyan).setOrigin(0.5));
    this.popupHolder(cont);
    this.tweens.add({ targets: cont, alpha: 1, scale: 1, duration: 300, ease: 'Back.easeOut' });
    const pulse = this.tweens.add({ targets: cont, scale: 1.06, duration: 480, delay: 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: cont, alpha: 0, y: cont.y - 30, delay: 2800, duration: 400, onComplete: () => { pulse.remove(); cont.destroy(); } });
  }

  toastPublic(s: string, color: string): void {
    this.toast(s, color);
  }

  /**
   * Popups over the arena, each in a holder that fades out while a cadet is near it and back once it moves off (owner,
   * 2026-12-23: "I need the popup to fade away if the cadet is anywhere near it"). Their own tweens run inside.
   */
  private popups: { holder: Phaser.GameObjects.Container; body: Bounded; hide: number; gone: boolean }[] = [];
  private popupHolder(body: Phaser.GameObjects.GameObject & Bounded): Phaser.GameObjects.Container {
    const holder = this.add.container(0, 0, [body]);
    const entry = { holder, body, hide: 0, gone: false };
    this.popups.push(entry);
    // Its holder goes on the next frame, never from in here: when the level is left with a popup up, the holder is what
    // is destroying it, and destroying that again broke the change of scene (2026-12-23).
    body.once(Phaser.GameObjects.Events.DESTROY, () => { entry.gone = true; });
    return holder;
  }

  /** How far a cadet must be from a popup (in tiles, past its edges) before it shows again. */
  static readonly POPUP_CLEAR = 1.2;
  private fadePopups(dt: number): void {
    for (const e of this.popups) if (e.gone) e.holder.destroy();
    this.popups = this.popups.filter((e) => !e.gone);
    if (!this.popups.length) return;
    const cadets = this.play.cadetsOnScreen();
    for (const e of this.popups) {
      const b = e.body.getBounds();
      const near = cadets.some((c) => {
        const m = c.tile * HudScene.POPUP_CLEAR;
        return c.x > b.left - m && c.x < b.right + m && c.y > b.top - m && c.y < b.bottom + m;
      });
      // About 0.2 s to fade out, 0.35 s to come back.
      e.hide = near ? Math.min(1, e.hide + dt / 0.2) : Math.max(0, e.hide - dt / 0.35);
      e.holder.setAlpha(1 - e.hide);
    }
  }

  private toastY = 0;
  private toast(s: string, color: string): void {
    const { width } = this.scale;
    // Owner: bigger, on screen longer, and pulsing toward the viewer like the title logo.
    const y = this.play.hudHeight + 78 + (this.toastY++ % 2) * 46;
    const t = text(this, width / 2, y, s, Math.min(36, width * 0.04), color, { title: true }).setOrigin(0.5).setAlpha(0).setScale(0.6);
    t.setStroke('#0b0f2a', 8);
    this.popupHolder(t);
    this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 260, ease: 'Back.easeOut' });
    const pulse = this.tweens.add({ targets: t, scale: 1.07, duration: 520, delay: 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({
      targets: t, alpha: 0, delay: 3000, duration: 350, onComplete: () => {
        pulse.remove();
        t.destroy();
      },
    });
  }

  private bossBanner(name: string): void {
    const { width } = this.scale;
    const kind = this.play.world.boss?.kind;
    const cont = this.add.container(0, 0);
    // Owner: smaller and shorter. A slim strip near the top, out of the way of the arena.
    const top = this.play.hudHeight + 8;
    const sh = 70;
    const stripe = this.add.graphics();
    stripe.fillStyle(0x200008, 0.8);
    stripe.fillRect(0, top, width, sh);
    stripe.lineStyle(2, UI.red, 1);
    stripe.lineBetween(0, top, width, top);
    stripe.lineBetween(0, top + sh, width, top + sh);
    cont.add(stripe);
    cont.add(text(this, width / 2, top + 14, '⚠ WARNING ⚠', 14, CSS.red, { title: true }).setOrigin(0.5));
    cont.add(text(this, width / 2, top + 36, name.toUpperCase(), 26, CSS.ink, { title: true }).setOrigin(0.5));
    if (kind) cont.add(text(this, width / 2, top + 58, `"${BOSS_TAUNTS[kind]}"`, 13, CSS.dim).setOrigin(0.5));
    cont.setAlpha(0);
    const nameT = cont.list[2] as Phaser.GameObjects.Text;
    this.tweens.add({ targets: nameT, scale: 1.06, duration: 420, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: cont, alpha: 1, duration: 200, yoyo: true, hold: 1300, onComplete: () => cont.destroy() });
    this.bossShownAt = this.time.now;
  }

  // ---- Pause ----

  showPause(on: boolean): void {
    if (!on) {
      this.overlay?.destroy();
      this.overlay = null;
      return;
    }
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0);
    cont.add(dimmer(this, 0.7));
    const pw = 380;
    const ph = Math.min(466, height - 16);
    const g = this.add.graphics();
    drawPanel(g, (width - pw) / 2, (height - ph) / 2, pw, ph, UI.cyan, 22);
    cont.add(g);
    // Esc / B / Start resume, like the pause key.
    const resume = () => this.play.togglePause(false);
    const layer = NavLayer.modal(this, cont, { back: resume, start: resume, wrap: true, memory: 'pause' });
    // Online nothing pauses: this is only a menu (the match goes on, your cadet stands still).
    cont.add(text(this, width / 2, (height - ph) / 2 + 40, this.play.online ? 'MENU' : 'PAUSED', 36, CSS.ink, { title: true }).setOrigin(0.5));
    const gap = Math.min(66, (ph - 120) / 5);
    const y0 = (height - ph) / 2 + 80 + gap / 2;
    // Battle: no Gear Shop (no upgrades in Battle); RESTART starts the match over (choice). Survival likewise.
    // Online the game goes on behind the menu (it can't wait for one PC); leaving puts a bot in your seat.
    const items: [string, () => void][] = this.play.online ? [
      ['RESUME', resume],
      ['SETTINGS', () => this.openSettings()],
      [this.play.online.ranked ? (this.play.run ? 'LEAVE (COSTS RATING)' : 'LEAVE (LAST PLACE)') : this.play.run ? 'LEAVE THE RUN' : 'LEAVE MATCH', () => this.play.leaveOnline('lobby')],
      ['QUIT TO MAIN MENU', () => this.play.leaveOnline('menu')],
    ] : this.play.run ? [
      ['RESUME', resume],
      ['RESTART', () => this.play.restart()],
      ['SETTINGS', () => this.openSettings()],
      ['SURVIVAL SETUP', () => this.quit('SurvivalSetup')],
      ['QUIT TO MAIN MENU', () => this.quit('Title')],
    ] : this.play.match ? [
      ['RESUME', resume],
      ['RESTART MATCH', () => this.play.rematch()],
      ['SETTINGS', () => this.openSettings()],
      ['MATCH SETUP', () => this.quit('BattleSetup')],
      ['QUIT TO MAIN MENU', () => this.quit('Title')],
    ] : [
      ['RESUME', resume],
      ['RESTART', () => this.play.restart()],
      ['SETTINGS', () => this.openSettings()],
      ['GEAR SHOP', () => this.leaveTo('Workshop')],
      // Owner (2026-12-15): quitting a level goes back to the main menu.
      ['QUIT TO MAIN MENU', () => this.quit('Title')],
    ];
    const made = items.map(([label, fn], i) => button(this, width / 2, y0 + i * gap, 280, Math.min(52, gap - 8), label, fn));
    for (const b of made) cont.add(b.root);
    layer.initial(made[0]!.nav);
    this.overlay = cont;
  }

  private openSettings(): void {
    this.scene.launch('Settings', { returnTo: HudScene.KEY });
    // The HUD is moved above everything when a level starts: put the overlay above it.
    this.scene.bringToTop('Settings');
    this.scene.pause();
    this.scene.get('Settings').events.once('closed', () => {
      this.scene.resume();
      this.play.refreshKeys();
    });
  }

  private quit(to: 'Title' | 'Map' | 'BattleSetup' | 'SurvivalSetup' | 'Scores' | 'Campaign' | 'Cosmetics', data?: object): void {
    ctx().music('musicMenu');
    this.scene.stop(this.play.scene.key);
    this.scene.start(to, data);
  }

  // ---- Results ----

  showResult(r: LevelResult): void {
    this.overlay?.destroy();
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0);
    cont.add(dimmer(this, 0.72));
    // What the level gave: the void bots' upgrade and the boss's special (both, when it happens on a boss level).
    const prizes: { icon: string; title: string; line: string }[] = [];
    if (r.won && r.reward) {
      const s = SPECIALS[r.reward as SpecialId];
      const cat = SPECIAL_CATEGORY[s.id];
      prizes.push({ icon: `pw_${s.id}`, title: `UNLOCKED: ${s.name.toUpperCase()}`, line: `${CATEGORY_NAMES[cat]}. ${s.describe(ctx().progress.cat[cat])}` });
    }
    const boss = this.play.world.info.boss;
    for (const [v, giver] of [[r.bossPrize, boss ? bossName(boss) : ''], [r.voidPrize, 'the void bots']] as const) {
      if (!r.won || !v) continue;
      prizes.push('id' in v
        ? { icon: `pw_${v.id}`, title: `+1 ${BASIC_NAMES[v.id].toUpperCase()}`, line: `From ${giver}. Yours for good: now level ${v.level} of ${BASIC[v.id].max}.` }
        : { icon: 'pw_scraps', title: `+${formatGold(v.scraps)} SCRAPS`, line: `From ${giver}. Every upgrade is maxed already.` });
    }
    // Co-op's score for the level (owner, 2026-12-29), or on a loss what it has cost so far.
    const extra = r.coop && !r.fall ? 34 : 0;
    const tall = (prizes.length ? 352 + prizes.length * 118 : r.won ? 400 : r.fall ? 340 : 330) + extra;
    // Short screens: two of them go side by side.
    const beside = prizes.length > 1 && height - 30 < tall;
    const pw = Math.min(beside ? 860 : 560, width - 40);
    const ph = Math.min(beside ? 470 + extra : tall, height - 30);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, r.won ? UI.lime : UI.red, 22);
    cont.add(g);
    // A bomb key or button still being pressed when the level ends must not click straight through.
    const layer = NavLayer.modal(this, cont, { armMs: 700 });
    const title = r.won ? (r.level === LEVEL_COUNT ? 'CAMPAIGN COMPLETE!' : 'LEVEL CLEAR!') : r.fall ? 'HARDCORE RUN OVER' : 'MISSION FAILED';
    // Short screens: tighter rows so the unlock panel, gold line and buttons never overlap.
    const k = ph < 440;
    const t = text(this, width / 2, py + (k ? 34 : 44), title, k ? 32 : 40, r.won ? CSS.lime : CSS.red, { title: true }).setOrigin(0.5).setScale(0.5);
    this.tweens.add({ targets: t, scale: 1, duration: 350, ease: 'Back.easeOut' });
    cont.add(t);
    let y = py + (k ? 74 : 100);
    if (r.won) {
      cont.add(text(this, width / 2, y, `Gold collected: ${formatGold(r.gold)}`, k ? 19 : 22, CSS.gold).setOrigin(0.5));
      y += k ? 26 : 34;
      cont.add(text(this, width / 2, y, `${r.firstClear ? 'First clear bonus' : 'Clear bonus'}: +${formatGold(r.bonus)}`, k ? 17 : 20, CSS.gold).setOrigin(0.5));
      y += k ? 25 : 34;
      cont.add(text(this, width / 2, y, `Robots destroyed: ${r.kills}   Time: ${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`, k ? 15 : 18, CSS.dim).setOrigin(0.5));
      y += k ? 20 : 30;
      if (r.coop && 'score' in r.coop) {
        const q = r.coop;
        const how = q.deaths ? `${q.deaths} DEATH${q.deaths === 1 ? '' : 'S'}` : 'DEATHLESS';
        const best = q.newBest ? 'NEW HIGH SCORE!' : `BEST ${formatScore(q.before)}`;
        cont.add(text(this, width / 2, y + (k ? 0 : 4), `CO-OP SCORE ${formatScore(q.score)}  ·  ${how}  ·  ${best}`, k ? 15 : 18, q.newBest ? CSS.lime : CSS.cyan, { title: true }).setOrigin(0.5));
        y += k ? 20 : 34;
      }
      const rh = k ? 84 : 108;
      const rw = beside ? (pw - 70) / 2 : pw - 60;
      prizes.forEach((prize, n) => {
        const rx = px + 30 + (beside ? n * (rw + 10) : 0);
        const ry = y + (beside ? 0 : n * (rh + 10));
        const cg = this.add.graphics();
        drawPanel(cg, rx, ry, rw, rh, UI.gold, 14, UI.panel2);
        cont.add(cg);
        const icon = this.add.image(rx + (k ? 42 : 50), ry + rh / 2, prize.icon).setScale(k ? 0.5 : 0.62);
        this.tweens.add({ targets: icon, scale: icon.scale * 1.12, duration: 500, yoyo: true, repeat: -1 });
        cont.add(icon);
        const tx = rx + (k ? 86 : 100);
        cont.add(text(this, tx, ry + (k ? 10 : 13), prize.title, k || beside ? 17 : 20, CSS.gold, { title: true }));
        cont.add(text(this, tx, ry + (k ? 34 : 40), prize.line, k || beside ? 13 : 15, CSS.dim, { style: { wordWrap: { width: rw - (k ? 100 : 120) } } }));
      });
    } else if (r.fall) {
      // A hardcore death (owner, 2026-12-19): the campaign starts over, and every scrap the run collected goes to Cosmetics.
      const f = r.fall;
      cont.add(text(this, width / 2, y, r.cause ? `Destroyed by ${r.cause}` : 'Destroyed', k ? 19 : 22, CSS.ink).setOrigin(0.5));
      y += k ? 30 : 38;
      cont.add(text(this, width / 2, y, `The hardcore campaign starts over from level 1.`, k ? 15 : 18, CSS.red).setOrigin(0.5));
      y += k ? 22 : 28;
      cont.add(text(this, width / 2, y, `This run cleared ${f.levels} level${f.levels === 1 ? '' : 's'}. Upgrades and specials are gone.`, k ? 14 : 16, CSS.dim).setOrigin(0.5));
      y += k ? 30 : 40;
      const bh0 = k ? 62 : 76;
      const cg = this.add.graphics();
      drawPanel(cg, px + 30, y, pw - 60, bh0, UI.gold, 14, UI.panel2);
      cont.add(cg);
      const dep = text(this, width / 2 + 14, y + bh0 * 0.36, f.testing ? 'NO SCRAPS DEPOSITED' : `+${formatGold(f.deposit)} SCRAPS FOR COSMETICS`, k ? 18 : 21, CSS.gold, { title: true }).setOrigin(0.5);
      cont.add(dep);
      cont.add(this.add.image(dep.x - dep.width / 2 - 18, dep.y, 'icon_gold').setScale(k ? 0.42 : 0.5));
      cont.add(text(this, width / 2, y + bh0 * 0.74, f.testing ? 'A testing cheat or bracket was on.' : 'Every scrap this run collected, spent or not.', k ? 13 : 15, CSS.dim).setOrigin(0.5));
    } else {
      cont.add(text(this, width / 2, y, r.cause ? `Destroyed by ${r.cause}` : 'Destroyed', 22, CSS.ink).setOrigin(0.5));
      y += 38;
      cont.add(text(this, width / 2, y, `Scraps lost: ${formatGold(r.gold)} collected + ${formatGold(r.penalty)} (5% of savings)`, 18, CSS.red).setOrigin(0.5));
      y += 34;
      cont.add(text(this, width / 2, y, 'Upgrades in the Gear Shop can help.', 18, CSS.dim).setOrigin(0.5));
      if (r.coop) cont.add(text(this, width / 2, y + 34, `CO-OP DEATHS ON THIS LEVEL: ${r.coop.deaths}`, 17, CSS.cyan, { title: true }).setOrigin(0.5));
    }
    const scrapLine = r.fall ? `Scraps for Cosmetics: ${formatGold(cosmeticScraps(ctx().progress))}` : `Scraps: ${formatGold(ctx().progress.gold)}`;
    cont.add(text(this, width / 2, py + ph - (k ? 82 : 108), scrapLine, k ? 18 : 20, CSS.gold).setOrigin(0.5));
    const by = py + ph - (k ? 38 : 50);
    const bh = k ? 46 : 54;
    const bw = Math.min(160, (pw - 60) / 3);
    // A fallen hardcore run starts again at level 1 (NEW RUN); its scraps can be spent at once in Cosmetics.
    const primary = r.won
      ? (r.level < LEVEL_COUNT ? button(this, width / 2 + bw + 10, by, bw, bh, 'NEXT', () => this.play.restart(r.level + 1)) : null)
      : r.fall ? button(this, width / 2 + bw + 10, by, bw, bh, 'NEW RUN', () => this.play.restart(1), { navId: 'newrun' })
      : button(this, width / 2 + bw + 10, by, bw, bh, 'RETRY', () => this.play.restart());
    const shop = r.fall
      ? button(this, width / 2, by, bw, bh, 'COSMETICS', () => this.quit('Cosmetics'), { navId: 'cosmetics' })
      : button(this, width / 2, by, bw, bh, 'GEAR SHOP', () => this.goWorkshop(r));
    const map = r.fall
      ? button(this, width / 2 - bw - 10, by, bw, bh, 'CAMPAIGN', () => this.quit('Campaign'), { navId: 'campaign' })
      : button(this, width / 2 - bw - 10, by, bw, bh, 'MAP', () => this.quit('Map'));
    for (const b of [primary, shop, map]) if (b) cont.add(b.root);
    // Enter, Space or A: the next level (or retry), as before.
    layer.initial((primary ?? shop).nav);
    this.overlay = cont;
    ctx().music('musicMenu');
  }

  /**
   * Gear Shop from the pause menu (owner): the level is kept, asleep, while you shop. It only restarts if you buy
   * something or change a special there (the shop asks first).
   */
  private leaveTo(key: 'Workshop'): void {
    ctx().music('musicMenu');
    const level = this.play.world.info.level;
    this.scene.sleep(this.play.scene.key);
    this.scene.sleep();
    this.scene.launch(key, { next: level, live: level });
    this.scene.bringToTop(key);
  }

  private goWorkshop(r: LevelResult): void {
    this.scene.stop(this.play.scene.key);
    this.scene.start('Workshop', { next: r.won ? Math.min(LEVEL_COUNT, r.level + 1) : r.level });
  }

  // ---- Touch controls ----

  private buildTouch(): void {
    const mk = (kind: 'bomb' | 'special', icon: string) => {
      const zone = this.add.zone(0, 0, 10, 10).setInteractive();
      const img = this.add.image(0, 0, icon);
      const label = text(this, 0, 0, '', 16, CSS.ink).setOrigin(0.5);
      const b = { zone, x: 0, y: 0, r: 40, kind, icon: img, label };
      zone.on('pointerdown', () => {
        if (kind === 'bomb') {
          this.play.input2.pressBomb();
          this.play.input2.bombHeldTouch = true;
        }
        else {
          this.play.input2.pressSpecial();
          this.play.input2.specialHeldTouch = true;
        }
        this.tweens.add({ targets: img, scale: img.scale * 0.85, duration: 60, yoyo: true });
      });
      const up = () => {
        if (kind === 'special') this.play.input2.specialHeldTouch = false;
        if (kind === 'bomb') this.play.input2.bombHeldTouch = false;
      };
      zone.on('pointerup', up);
      zone.on('pointerout', up);
      this.btns.push(b);
    };
    mk('bomb', 'icon_bombBtn');
    const load = this.play.world.load;
    if (hasSpecial(load, 'remote')) mk('special', 'icon_sp_remote');
  }

  private layoutTouch(): void {
    if (!this.touch) return;
    const { width, height } = this.scale;
    const s = Math.min(height, width * 0.6) * ctx().progress.settings.stick;
    const safeR = ctx().services.readSafeArea().right;
    const big = s * 0.13;
    for (const b of this.btns) {
      if (b.kind === 'bomb') {
        b.x = width - big - 30 - safeR;
        b.y = height - big - 30;
        b.r = big;
      } else if (b.kind === 'special') {
        b.x = width - big * 2 - 30 - safeR - big * 0.95;
        b.y = height - big * 0.75 - 26;
        b.r = big * 0.72;
      } else {
        b.x = width - big - 30 - safeR - big * 0.2;
        b.y = height - big * 2.75 - 34;
        b.r = big * 0.72;
      }
      b.zone.setPosition(b.x, b.y).setSize(b.r * 2.3, b.r * 2.3);
      b.zone.input?.hitArea.setTo(0, 0, b.r * 2.3, b.r * 2.3);
      b.icon.setPosition(b.x, b.y).setScale((b.r * 1.25) / 64);
      b.label.setPosition(b.x, b.y + b.r * 0.72);
    }
  }

  private setupTouchInput(): void {
    if (!this.touch) return;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.overlay || this.stickId !== null) return;
      const { width } = this.scale;
      if (p.x > width * 0.5 || p.y < this.play.hudHeight) return;
      this.stickId = p.id;
      this.stickBase.set(p.x, p.y);
      this.stickPos.set(p.x, p.y);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.id !== this.stickId) return;
      this.stickPos.set(p.x, p.y);
      const max = 70 * ctx().progress.settings.stick;
      const dx = p.x - this.stickBase.x;
      const dy = p.y - this.stickBase.y;
      const len = Math.hypot(dx, dy);
      // The base follows the finger when dragged far, so direction changes stay quick.
      if (len > max) {
        this.stickBase.x = p.x - (dx / len) * max;
        this.stickBase.y = p.y - (dy / len) * max;
      }
      this.updateStick();
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (p.id !== this.stickId) return;
      this.stickId = null;
      this.play.input2.touchDir = null;
      this.play.input2.touchVec = null;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  private updateStick(): void {
    const dx = this.stickPos.x - this.stickBase.x;
    const dy = this.stickPos.y - this.stickBase.y;
    const len = Math.hypot(dx, dy);
    const dead = 12;
    if (len < dead) {
      this.play.input2.touchDir = null;
      this.play.input2.touchVec = null;
      return;
    }
    // 8-way: diagonals cover the middle 40 degrees between two axes.
    const ax = Math.abs(dx) / len;
    const ay = Math.abs(dy) / len;
    const diag = Math.min(ax, ay) > Math.sin((25 * Math.PI) / 180);
    this.play.input2.touchVec = {
      x: diag || ax > ay ? Math.sign(dx) : 0,
      y: diag || ay >= ax ? Math.sign(dy) : 0,
    };
    const cur = this.play.input2.touchDir;
    // Hysteresis: keep the current axis unless the other one is clearly stronger.
    const horiz = Math.abs(dx) > Math.abs(dy);
    let d: Dir = horiz ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    if (cur !== null) {
      const curH = cur === 1 || cur === 3;
      if (curH !== horiz && Math.abs(Math.abs(dx) - Math.abs(dy)) < len * 0.2) d = curH ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    }
    this.play.input2.touchDir = d;
  }

  // ---- Per-frame drawing ----

  override update(_t: number, dms: number): void {
    this.fadePopups(Math.min(0.1, dms / 1000));
    const w = this.play.world;
    const { width } = this.scale;
    const h = this.play.hudHeight;
    const g = this.g;
    g.clear();
    // Top bar.
    g.fillGradientStyle(0x0b1230, 0x0b1230, 0x060a1c, 0x060a1c, 0.96, 0.96, 0.96, 0.96);
    g.fillRect(0, 0, width, h);
    g.lineStyle(2, UI.cyan, 0.7);
    g.lineBetween(0, h, width, h);
    const pad = Math.max(10, ctx().services.readSafeArea().left);
    this.scoreText.setVisible(false);
    if (this.play.match) {
      this.drawBattleBar(g, pad, h);
      this.drawOxygen(g, h + 14);
      this.drawTouch();
      return;
    }
    // HP.
    const p = w.player;
    const frac = Math.max(0, p.hp / p.maxHp);
    this.hpShown += (frac - this.hpShown) * 0.15;
    const many = w.players.length > 1;
    let bw = Math.min(260, width * 0.2);
    if (many) bw = this.drawCells(g, pad, h) - 40;
    else {
      g.fillStyle(0xff3a5a, 1);
      bar(g, pad + 40, h / 2 + 8, bw, 12, this.hpShown, frac < 0.3 ? 0xff3a5a : frac < 0.6 ? 0xffb02e : 0x5cff7a);
      this.hpText.setText(`${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`).setPosition(pad + 42, h / 2 - 16);
    }
    this.drawIcon(g, 'hp', pad + 20, h / 2);
    this.hpIcon?.setVisible(!many);
    this.hpText.setVisible(!many);
    this.drawViews(g, h);
    if (w.survival) {
      this.drawSurvivalBar(h);
      this.drawMates(g, h);
      this.drawOxygen(g, h + 14);
      this.drawTouch();
      return;
    }
    // Gold.
    const gx = pad + 40 + bw + 34;
    this.goldIcon(gx, h / 2);
    this.goldText.setText(`+${formatGold(w.roundGold)}`).setPosition(gx + 22, h / 2 - 13);
    // Level / robots / portal.
    this.levelText.setText(w.info.boss ? `BOSS ${w.info.level}` : `LEVEL ${w.info.level}`);
    const hc = isHardcore(ctx().progress);
    this.levelText.setY(hc ? h / 2 - h * 0.13 : h / 2);
    if (hc) this.hcTag ??= text(this, 0, 0, 'HARDCORE', h < 56 ? 11 : 13, CSS.red, { title: true }).setOrigin(0.5);
    this.hcTag?.setVisible(hc).setPosition(width / 2, h / 2 + h * 0.22);
    const alive = robotsAlive(w);
    this.robotText.setText(`${alive}`);
    this.robotIcon.setPosition(width / 2 + 110, h / 2);
    this.robotText.setPosition(width / 2 + 130, h / 2 - 13);
    const portalLevel = true;
    this.portalIcon.setVisible(portalLevel).setPosition(width / 2 + 185, h / 2).setAlpha(w.portal.revealed ? 1 : 0.3).setTint(w.portal.open ? 0xffffff : 0xff6070);
    // Hidden upgrade status (owner: make it obvious, drawn like the pickup itself: its power-up panel). Still hidden: a
    // dim grey panel with a "+". Out of its brick, waiting on the floor: its own panel, pulsing. Collected: bright, with
    // a green check badge (its own panel when found this run).
    const got = ctx().progress.found.includes(w.info.level);
    const loose = !got && w.pickups.find((pk) => pk.kind === 'upgrade' && !pk.wins && !pk.boss);
    const state = got ? 'got' : loose ? 'loose' : 'hidden';
    const key = got && this.play.foundUpgrade ? `pw_${this.play.foundUpgrade}` : loose ? `pw_${loose.upgrade ?? 'scraps'}` : 'pw_hidden';
    const ux = width / 2 + (portalLevel ? 236 : 189);
    const uy = h / 2;
    const now = this.time.now / 1000;
    const small = 0.3;
    if (key + state !== this.upKey) {
      this.upKey = key + state;
      this.upIcon.setTexture(key);
      if (got) this.tweens.add({ targets: this.upIcon, scale: { from: small * 2, to: small }, duration: 500, ease: 'Back.easeOut' });
    }
    const pulse = state === 'loose' ? 0.5 + 0.5 * Math.sin(now * 8) : 0;
    this.upIcon.setPosition(ux, uy).setAlpha(state === 'hidden' ? 0.45 : 1);
    if (!this.tweens.isTweening(this.upIcon)) this.upIcon.setScale(state === 'loose' ? small * (1 + 0.14 * pulse) : small);
    this.upBadge.setVisible(got).setPosition(ux + 17, uy + 15).setScale(0.36).setTint(0x5dff7a);
    // Boss bar.
    const b = w.boss;
    if (b && b.awake && !b.dead) {
      const bbw = Math.min(520, width * 0.5);
      const bx = (width - bbw) / 2;
      const by = h + 14;
      g.fillStyle(0x000000, 0.5);
      g.fillRoundedRect(bx - 8, by - 6, bbw + 16, 40, 8);
      bar(g, bx, by + 14, bbw, 14, b.hp / b.maxHp, b.enraged ? 0xff3a4a : 0xff8a2a);
      this.bossText.setVisible(true).setText(bossName(b.kind).toUpperCase()).setPosition(width / 2, by + 3);
    } else this.bossText.setVisible(false);
    this.drawOxygen(g, h + (b && b.awake && !b.dead ? 62 : 14));
    // Specials with a button or a knack.
    const load = w.load;
    const k = ctx().progress.settings.keys;
    const hints: string[] = [];
    if (hasSpecial(load, 'remote')) hints.push(`[${actionPrompt('special', k)}] Detonate remote bombs`);
    if (hasSpecial(load, 'line')) hints.push(`Line bombs: press ${actionPrompt('bomb', k)} twice`);
    this.hintText.setVisible(!this.touch && hints.length > 0).setText(hints.join('\n'));
    // Touch.
    this.drawTouch();
  }

  /**
   * The oxygen tank, every mode (owner, 2026-12-17: Survival and Battle had none): the one of the people playing who is
   * shortest of air, named when there are several; `top` is just under the top bar (or the boss's). Bots' tanks show
   * on their tags in Battle (drawBattleBar).
   */
  private drawOxygen(g: Phaser.GameObjects.Graphics, top: number): void {
    const w = this.play.world;
    const water = w.hazards.water;
    // Online, each player's screen shows their own.
    const online = this.play.online;
    const people = w.players.filter((q) => (online ? q.id === online.mySeat : !q.bot) && !q.dead && !q.won);
    if (!water || !people.length) {
      this.oxyText.setVisible(false);
      return;
    }
    const { width } = this.scale;
    const who = people.reduce((a, q) => (oxygenOf(w, q) < oxygenOf(w, a) ? q : a));
    const left = oxygenOf(w, who);
    const ow = Math.min(360, width * 0.34);
    const f = left / water.total;
    const low = f < OXYGEN_WARN && !inAirAt(w, Math.round(who.x), Math.round(who.y));
    bar(g, (width - ow) / 2, top + 12, ow, 12, f, low ? (Math.floor(this.time.now / 250) % 2 ? 0xff3a5a : 0x7ff6ff) : 0x3ee8ff);
    const tag = this.personTag(who.id);
    this.oxyText.setVisible(true).setText(tag ? `OXYGEN · ${tag} · ${Math.ceil(left)}s` : `OXYGEN ${Math.ceil(left)}s`).setPosition(width / 2, top + 2);
  }

  /** A person's tag when several people play (P1, P2...; in Battle their seat's), or '' for one alone. */
  private personTag(pid: number): string {
    const w = this.play.world;
    if (this.play.online || w.players.filter((q) => !q.bot).length < 2) return '';
    return this.play.match?.seats[pid]?.label ?? `P${pid + 1}`;
  }

  /**
   * Same screen, in the top bar: every player's tag in their suit's colour over their HP bar. Down: the bar becomes
   * the bleed-out time, red ("DOWN"); bled out: "OUT". Returns where the next item may start.
   */
  private drawCells(g: Phaser.GameObjects.Graphics, pad: number, h: number): number {
    const w = this.play.world;
    const n = w.players.length;
    const { width } = this.scale;
    const cw = Math.round(Phaser.Math.Clamp((width * 0.4 - 140) / n - 12, 70, 150));
    const colors = this.play.colors;
    w.players.forEach((q, i) => {
      const x = pad + i * (cw + 12);
      const col = colors[i] ?? i;
      const plate = CADET_COLORS[col]!.plate;
      const css = `rgb(${plate[0]},${plate[1]},${plate[2]})`;
      const c = (this.cells[i] ??= { tag: text(this, 0, 0, '', 15, css, { title: true }), shown: 1 });
      const downed = q.downed === true;
      const out = q.dead && !downed;
      // Online, their name (cut to fit beside the HP).
      const seat = this.play.online?.seats[i];
      const cut = Math.max(4, Math.floor(cw / 11) - 4);
      const who = seat ? ([...seat.label].length > cut ? `${[...seat.label].slice(0, cut - 1).join('')}…` : seat.label) : `P${i + 1}`;
      const label = downed ? `${who}  DOWN` : out ? `${who}  OUT` : q.won ? `${who}  ✓` : `${who}  ${Math.max(0, Math.ceil(q.hp))}`;
      c.tag.setText(label).setPosition(x + 2, h / 2 - 20).setColor(downed ? CSS.red : out ? CSS.mute : css);
      g.fillStyle(PLAYER_TINTS[col] ?? 0xffffff, out ? 0.3 : 1).fillRoundedRect(x - 6, h / 2 - 16, 3, 28, 1.5);
      if (downed) {
        const f = Number.isFinite(q.bleed ?? Infinity) ? Math.max(0, (q.bleed ?? 0) / BLEED_OUT) : 1;
        const blink = f < 0.3 && Math.floor(this.time.now / 200) % 2 === 0;
        bar(g, x, h / 2 + 10, cw, 9, f, blink ? 0xffffff : 0xff3a4a);
        return;
      }
      const frac = out ? 0 : Math.max(0, q.hp / q.maxHp);
      c.shown += (frac - c.shown) * 0.15;
      bar(g, x, h / 2 + 10, cw, 9, c.shown, frac < 0.3 ? 0xff3a5a : frac < 0.6 ? 0xffb02e : 0x5cff7a);
    });
    return pad + n * (cw + 12);
  }

  /** The lines between same-screen views, each quarter's player tag, and the overview's label. */
  private drawViews(g: Phaser.GameObjects.Graphics, h: number): void {
    const s = this.play.split;
    const rects = s && s.mode !== 'one' ? s.rects : [];
    const { width, height } = this.scale;
    if (rects.length > 1) {
      g.fillStyle(0x060a1c, 1);
      if (s!.mode === 'two') g.fillRect(width / 2 - 3, h, 6, height - h);
      else {
        g.fillRect(width / 2 - 3, h, 6, height - h);
        g.fillRect(0, rects[2]!.y - 3, width, 6);
      }
      g.lineStyle(1.5, UI.cyan, 0.5);
      g.lineBetween(width / 2, h, width / 2, height);
      if (s!.mode === 'quad') g.lineBetween(0, rects[2]!.y, width, rects[2]!.y);
    }
    const quad = s?.mode === 'quad';
    const n = this.play.world.players.length;
    for (let i = 0; i < 4; i++) {
      const r = quad ? rects[i] : undefined;
      if (!r) {
        this.viewTags[i]?.setVisible(false);
        continue;
      }
      const col = this.play.colors[i] ?? i;
      const plate = CADET_COLORS[col]!.plate;
      const t = (this.viewTags[i] ??= text(this, 0, 0, '', 16, CSS.ink, { title: true }));
      t.setVisible(true).setPosition(r.x + 12, r.y + 8);
      if (i < n) t.setText(`P${i + 1}`).setColor(`rgb(${plate[0]},${plate[1]},${plate[2]})`);
      else t.setText('OVERVIEW').setColor(CSS.dim);
    }
  }

  /** A player's controller came unplugged (null: it's back). Everything waits for A on it, or on a free controller. */
  padLost(i: number | null, color: number, label?: string): void {
    this.padCard?.destroy();
    this.padCard = null;
    if (i === null) return;
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(1000);
    cont.add(dimmer(this, 0.6));
    const pw = Math.min(560, width - 40);
    const ph = 190;
    const g = this.add.graphics();
    const tint = PLAYER_TINTS[color] ?? UI.cyan;
    drawPanel(g, (width - pw) / 2, (height - ph) / 2, pw, ph, tint, 20);
    cont.add(g);
    const plate = CADET_COLORS[color]!.plate;
    cont.add(text(this, width / 2, height / 2 - 46, `PLAYER ${label ? label.slice(1) : i + 1}: CONTROLLER UNPLUGGED`, 24, `rgb(${plate[0]},${plate[1]},${plate[2]})`, { title: true }).setOrigin(0.5));
    cont.add(text(this, width / 2, height / 2 + 8, `Plug it back in and press A,
or press A on any free controller to play on.`, 18, CSS.dim, { style: { align: 'center' } }).setOrigin(0.5));
    this.padCard = cont;
  }

  // ---- Survival ----

  /** The run's start: SURVIVE!, the arena, then GO. */
  private survivalIntro(): void {
    if (ctx().debug && new URLSearchParams(location.search).get('nointro') === '1') return;
    const run = this.play.run!;
    const om = this.play.online;
    // Online the opening count is the game's own, as in Battle; come in after it: no intro.
    if (om && om.game.state.ready <= 0) return;
    if (!om) this.play.hold(true);
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(500);
    const title = text(this, width / 2, height * 0.38, 'SURVIVE!', 64, CSS.gold, { title: true }).setOrigin(0.5).setScale(0.5);
    const high = boardOf(ctx().progress.modes.survival.scores ?? {}, run.type, this.play.world.players.length > 1)[0]?.score;
    const sub = `${run.type === 'regular' ? 'PLAIN ARENA' : TYPE_NAMES[run.type].toUpperCase()}${run.type !== 'regular' ? ` (${run.setup.hazards.toUpperCase()})` : ''}  ·  ${run.setup.difficulty.toUpperCase()}${high ? `  ·  HIGH SCORE ${formatScore(high)}` : ''}`;
    const subT = text(this, width / 2, height * 0.38 + 56, sub, 20, CSS.cyan, { title: true }).setOrigin(0.5).setAlpha(0);
    cont.add([title, subT]);
    this.tweens.add({ targets: title, scale: 1, duration: 380, ease: 'Back.easeOut' });
    this.tweens.add({ targets: subT, alpha: 1, duration: 300, delay: 200 });
    if (om) {
      this.countCard = cont;
      return;
    }
    this.time.delayedCall(1500, () => {
      cont.destroy();
      this.go();
    });
  }

  /** Online Survival: where teammates off the screen are, an arrow at its edge in their colour (red: down). */
  private mateTags: Phaser.GameObjects.Text[] = [];
  private drawMates(g: Phaser.GameObjects.Graphics, top: number): void {
    const om = this.play.online;
    if (!om?.run) return;
    const w = this.play.world;
    const { width, height } = this.scale;
    const eyes = this.play.eyes();
    w.players.forEach((p, i) => {
      const tag = (this.mateTags[i] ??= text(this, 0, 0, '', 14, CSS.ink, { title: true }).setOrigin(0.5).setDepth(40));
      const at = this.play.screenAt(p);
      const side = at.x < 0 ? -1 : at.x > width ? 1 : 0;
      const show = i !== eyes && !p.won && (!p.dead || !!p.downed) && side !== 0;
      tag.setVisible(show);
      if (!show) return;
      const col = this.play.colors[i] ?? i;
      const down = p.downed === true;
      const x = side < 0 ? 26 : width - 26;
      const y = Phaser.Math.Clamp(at.y, top + 40, height - 30);
      const pulse = down ? 1 + 0.18 * Math.sin(this.time.now / 110) : 1;
      g.fillStyle(0x060a1c, 0.85).fillTriangle(x + side * 19 * pulse, y, x - side * 11 * pulse, y - 17 * pulse, x - side * 11 * pulse, y + 17 * pulse);
      g.fillStyle(down ? UI.red : PLAYER_TINTS[col] ?? 0xffffff, 1).fillTriangle(x + side * 14 * pulse, y, x - side * 8 * pulse, y - 12 * pulse, x - side * 8 * pulse, y + 12 * pulse);
      const plate = CADET_COLORS[col]!.plate;
      const ink = down ? CSS.red : `rgb(${plate[0]},${plate[1]},${plate[2]})`;
      if (tag.style.color !== ink) tag.setColor(ink);
      tag.setText(`${om.seats[i]?.label ?? ''}${down ? ' DOWN' : ''}`);
      tag.setPosition(side < 0 ? 12 + tag.width / 2 : width - 12 - tag.width / 2, y + 27);
    });
  }

  /** The top bar in Survival: the time you've lasted in the middle, and the robots destroyed. */
  private drawSurvivalBar(h: number): void {
    const w = this.play.world;
    const { width } = this.scale;
    for (const o of [this.goldText, this.portalIcon, this.upIcon, this.upBadge, this.goldImg]) o?.setVisible(false);
    this.levelText.setText(clockOf(w.time)).setPosition(width / 2, h / 2);
    this.robotIcon.setPosition(width / 2 + 110, h / 2);
    this.robotText.setText(`${w.kills}`).setPosition(width / 2 + 130, h / 2 - 13);
    // The score (owner, 2026-12-17), right of the robots destroyed.
    this.scoreText.setVisible(true).setText(`SCORE ${formatScore(w.survival?.score ?? 0)}`).setPosition(width / 2 + 200, h / 2);
  }

  /**
   * Everyone is out: the score (owner, 2026-12-17), the best on this level type's board and where this one came on it
   * and on the board of every type, how long you lasted, and what next.
   */
  showSurvival(r: SurvivalResult): void {
    this.overlay?.destroy();
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0);
    cont.add(dimmer(this, 0.72));
    const pw = Math.min(640, width - 40);
    const ph = Math.min(this.play.online?.ranked ? 400 : 350, height - 30);
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const top = r.typeRank === 1;
    const g = this.add.graphics();
    drawPanel(g, px, py, pw, ph, top ? UI.gold : UI.red, 22);
    cont.add(g);
    const layer = NavLayer.modal(this, cont, { armMs: 800 });
    cont.add(text(this, width / 2, py + 30, 'SCORE', 18, CSS.dim, { title: true }).setOrigin(0.5));
    const t = text(this, width / 2, py + 74, formatScore(r.score), 48, top ? CSS.gold : CSS.ink, { title: true }).setOrigin(0.5).setScale(0.5);
    this.tweens.add({ targets: t, scale: 1, duration: 350, ease: 'Back.easeOut' });
    cont.add(t);
    cont.add(text(this, width / 2, py + 128, top ? 'NEW HIGH SCORE!' : `HIGH SCORE: ${formatScore(r.top)}`, 22, top ? CSS.lime : CSS.gold, { title: true }).setOrigin(0.5));
    const board = `${boardName(r.type)}${r.coop ? ' CO-OP' : ''}`;
    const ranks = [r.typeRank ? `#${r.typeRank} ON ${board}` : '', r.overallRank ? `#${r.overallRank} OF ALL` : ''].filter(Boolean).join('   ·   ');
    cont.add(text(this, width / 2, py + 164, ranks || (r.kept ? 'NOT IN THE TOP 10 THIS TIME' : 'YOU JOINED ON THE WAY: ONLY A WHOLE RUN GOES ON YOUR SCOREBOARD'), 16, ranks ? CSS.cyan : CSS.mute, { title: true }).setOrigin(0.5));
    cont.add(text(this, width / 2, py + 204, `Lasted ${clockOf(r.time)}${r.newBest ? ' (your longest)' : ''}   ·   Robots destroyed: ${r.kills}   ·   Power-ups: ${r.drops}`, 16, CSS.dim).setOrigin(0.5));
    // What it was played on, and what that does to the score.
    const bonus = [r.escalating ? ESCALATING_SCORE : 1, DIFFICULTY_SCORE[r.difficulty]].reduce((a, b) => a * b, 1);
    const kind = `${r.type === 'regular' ? 'Plain arena' : `${TYPE_NAMES[r.type]}, ${r.escalating ? 'Escalating' : 'Classic'}`}, ${DIFFICULTY_NAMES[r.difficulty]}${bonus !== 1 ? `  (scores x${bonus})` : ''}`;
    cont.add(text(this, width / 2, py + 230, kind, 15, CSS.mute).setOrigin(0.5));
    const by = py + ph - 50;
    if (this.play.online) {
      const ow = Math.min(220, (pw - 60) / 2);
      const lobby = this.onwards(width / 2 - ow / 2 - 10, by, ow, 52);
      if (this.play.online.ranked) this.ratingLine(cont, by - 70);
      const out = button(this, width / 2 + ow / 2 + 10, by, ow, 52, 'MAIN MENU', () => this.play.leaveOnline('menu'), { size: 17 });
      for (const b of [lobby, out]) cont.add(b.root);
      layer.initial(lobby.nav);
      this.overlay = cont;
      return;
    }
    const bw = Math.min(140, (pw - 70) / 4);
    const xs = [-1.5, -0.5, 0.5, 1.5].map((k) => width / 2 + k * (bw + 12));
    const again = button(this, xs[0]!, by, bw, 52, 'AGAIN', () => this.play.restart(), { size: 17 });
    const scores = button(this, xs[1]!, by, bw, 52, 'SCORES', () => this.quit('Scores', { type: r.type, coop: r.coop } satisfies ScoresData), { size: 17 });
    const setup = button(this, xs[2]!, by, bw, 52, 'SETUP', () => this.quit('SurvivalSetup'), { size: 17 });
    const menu = button(this, xs[3]!, by, bw, 52, 'MAIN MENU', () => this.quit('Title'), { size: 16 });
    for (const b of [again, scores, setup, menu]) cont.add(b.root);
    layer.initial(again.nav);
    this.overlay = cont;
  }

  // ---- Battle ----

  /** The round's start (no cards): ROUND N, the arena, then GO. */
  private battleIntro(): void {
    const m = this.play.match!;
    if (ctx().debug && new URLSearchParams(location.search).get('nointro') === '1') return;
    const om = this.play.online;
    // Online the count is the game's own (READY_FRAMES: the same frame on every PC, bots waiting too): the title
    // shows while it lasts and GO! comes as it ends (netStatus). Come in after it: no intro.
    if (om && om.game.state.ready <= 0) return;
    if (!om) this.play.hold(true);
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0).setDepth(500);
    const title = text(this, width / 2, height * 0.38, `ROUND ${m.round}`, 64, CSS.ink, { title: true }).setOrigin(0.5).setScale(0.5);
    const type = this.play.world.info.type;
    const sub = `${m.setup.firstTo === 1 ? 'ONE ROUND' : `FIRST TO ${m.setup.firstTo}`}  ·  ${type === 'regular' ? 'PLAIN ARENA' : TYPE_NAMES[type].toUpperCase()}${type !== 'regular' && m.setup.hazards === 'escalating' ? ' (ESCALATING)' : ''}`;
    const subT = text(this, width / 2, height * 0.38 + 56, sub, 20, CSS.cyan, { title: true }).setOrigin(0.5).setAlpha(0);
    cont.add([title, subT]);
    this.tweens.add({ targets: title, scale: 1, duration: 380, ease: 'Back.easeOut' });
    this.tweens.add({ targets: subT, alpha: 1, duration: 300, delay: 200 });
    if (om) {
      this.countCard = cont;
      return;
    }
    this.time.delayedCall(1500, () => {
      cont.destroy();
      this.go();
    });
  }

  /** Online: the round's opening count on screen, until the game's own count is over. */
  private countCard: Phaser.GameObjects.Container | null = null;

  /** The top bar in Battle: every cadet's tag and round wins (a team's wins on each of its cadets), and the clock. */
  private battleCells: { tag: Phaser.GameObjects.Text; cups: Phaser.GameObjects.Image[] }[] = [];
  private battleClock: Phaser.GameObjects.Text | null = null;
  private drawBattleBar(g: Phaser.GameObjects.Graphics, pad: number, h: number): void {
    const w = this.play.world;
    const m = this.play.match!;
    const { width } = this.scale;
    for (const o of [this.hpText, this.goldText, this.robotText, this.portalIcon, this.robotIcon, this.upIcon, this.upBadge, this.hpIcon, this.goldImg, this.bossText]) o?.setVisible(false);
    this.hintText.setVisible(false);
    // The clock and the round in the middle; sudden death in red once it's coming.
    const b = w.battle!;
    const t = Math.floor(w.time);
    const clock = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    const sdSoon = Number.isFinite(b.sdAt) && w.time > b.sdAt - 10;
    this.levelText.setText(`ROUND ${m.round}`).setPosition(width / 2, h / 2 - 11).setFontSize(18);
    if (!this.battleClock) this.battleClock = text(this, 0, 0, '', 20, CSS.ink, { title: true }).setOrigin(0.5);
    this.battleClock.setPosition(width / 2, h / 2 + 12).setText(w.time >= b.sdAt ? `SUDDEN DEATH  ${clock}` : clock)
      .setColor(sdSoon ? (Math.floor(this.time.now / 300) % 2 ? CSS.red : CSS.ink) : CSS.dim);
    // Seats: left of the clock and right of it, half each.
    const n = m.seats.length;
    const half = Math.ceil(n / 2);
    const avail = width / 2 - 110 - pad - 60;
    const cw = Math.round(Phaser.Math.Clamp(avail / half - 10, 60, 150));
    m.seats.forEach((s, i) => {
      const right = i >= half;
      const k = right ? i - half : i;
      const x = right ? width / 2 + 110 + k * (cw + 10) : pad + k * (cw + 10);
      const p = w.players[i]!;
      const plate = CADET_COLORS[s.color]!.plate;
      const css = `rgb(${plate[0]},${plate[1]},${plate[2]})`;
      const cell = (this.battleCells[i] ??= { tag: text(this, 0, 0, '', 15, css, { title: true }), cups: [] });
      cell.tag.setText(p.dead ? `${s.label}  ✖` : s.label).setPosition(x + 4, h / 2 - 20).setColor(p.dead ? CSS.mute : css);
      g.fillStyle(PLAYER_TINTS[s.color] ?? 0xffffff, p.dead ? 0.3 : 1).fillRoundedRect(x - 4, h / 2 - 16, 3, 28, 1.5);
      // Water: everyone's tank, a thin strip along the bottom of its seat.
      const water = w.hazards.water;
      if (water && !p.dead) {
        const f = oxygenOf(w, p) / water.total;
        bar(g, x, Math.min(h - 6, h / 2 + 23), cw - 10, 3, f, f < OXYGEN_WARN ? 0xff3a5a : 0x3ee8ff);
      }
      if (m.setup.teams) g.fillStyle(toInt(hex(TEAM_CSS[s.team] ?? '#ffffff')), 1).fillCircle(x + cw - 8, h / 2 - 12, 5);
      // Round wins: a cup for each, out of what it takes.
      const won = m.wins[seatSide(m, i)] ?? 0;
      for (let c = 0; c < m.setup.firstTo; c++) {
        const cup = (cell.cups[c] ??= this.add.image(0, 0, 'icon_trophy'));
        const size = Math.min(18, (cw - 8) / m.setup.firstTo);
        cup.setPosition(x + 4 + size / 2 + c * size, h / 2 + 12).setScale((size / 64) * 1.1).setAlpha(c < won ? 1 : 0.16).setTint(c < won ? 0xffffff : 0x8090b0);
      }
    });
  }

  /**
   * The round is over: who won it and the score; then the next round, or the match's winner and what next. Online
   * the next round comes by itself, on every PC at once (the card counts down the game's own clock), and once the
   * match is won it is back to the lobby. `next` null: take the card down (online, a drop changed the round's end).
   */
  showRound(next: BattleMatch | null, winner: number | null, champion: number | null, online = false): void {
    this.overlay?.destroy();
    this.overlay = null;
    this.roundNote = null;
    if (!next) return;
    const { width, height } = this.scale;
    const cont = this.add.container(0, 0);
    cont.add(dimmer(this, 0.6));
    const m = next;
    const pw = Math.min(620, width - 40);
    const rows = m.setup.teams ? new Set(m.seats.map((s) => s.team)).size : m.seats.length;
    const ph = Math.min(height - 30, 190 + rows * 34 + (champion !== null ? 70 : 20) + (champion !== null && m.ranked ? 44 : 0));
    const px = (width - pw) / 2;
    const py = (height - ph) / 2;
    const g = this.add.graphics();
    const accent = champion !== null ? UI.gold : winner === null ? UI.mute : UI.lime;
    drawPanel(g, px, py, pw, ph, accent, 22);
    cont.add(g);
    const who = (side: number) => sideName(m, side, TEAM_NAMES);
    const title = champion !== null ? `${who(champion)} WINS THE MATCH!` : winner === null ? 'DRAW!' : `${who(winner)} WINS THE ROUND!`;
    const t = text(this, width / 2, py + 40, title, champion !== null ? 32 : 30, champion !== null ? CSS.gold : winner === null ? CSS.ink : CSS.lime, { title: true }).setOrigin(0.5).setScale(0.5);
    this.tweens.add({ targets: t, scale: 1, duration: 350, ease: 'Back.easeOut' });
    cont.add(t);
    // The score.
    const sides: { side: number; label: string; color: string }[] = [];
    if (m.setup.teams) {
      for (const team of [...new Set(m.seats.map((s) => s.team))].sort()) sides.push({ side: team + 1, label: `${TEAM_NAMES[team]} TEAM`, color: TEAM_CSS[team] ?? CSS.ink });
    } else {
      m.seats.forEach((s, i) => {
        const plate = CADET_COLORS[s.color]!.plate;
        sides.push({ side: 100 + i, label: sideName(m, 100 + i, TEAM_NAMES), color: `rgb(${plate[0]},${plate[1]},${plate[2]})` });
      });
    }
    let y = py + 92;
    for (const s of sides) {
      const won = m.wins[s.side] ?? 0;
      cont.add(text(this, px + 60, y, s.label, 18, s.color, { title: true }).setOrigin(0, 0.5));
      for (let c = 0; c < m.setup.firstTo; c++) {
        const cup = this.add.image(px + pw - 60 - (m.setup.firstTo - 1 - c) * 30, y, 'icon_trophy').setScale(0.42).setAlpha(c < won ? 1 : 0.15);
        if (c >= won) cup.setTint(0x8090b0);
        cont.add(cup);
      }
      y += 34;
    }
    if (online && champion === null) {
      // The game's clock: the same second on every PC.
      this.roundNote = text(this, width / 2, py + ph - 34, 'NEXT ROUND IN 4', 18, CSS.dim).setOrigin(0.5);
      cont.add(this.roundNote);
    } else if (online) {
      const layer = NavLayer.modal(this, cont, { armMs: 900 });
      const by = py + ph - 46;
      const bw = Math.min(220, (pw - 60) / 2);
      const lobby = this.onwards(width / 2 - bw / 2 - 10, by, bw, 50);
      if (m.ranked) this.ratingLine(cont, by - 70);
      const menu = button(this, width / 2 + bw / 2 + 10, by, bw, 50, 'MAIN MENU', () => this.play.leaveOnline('menu'), { size: 17 });
      for (const b of [lobby, menu]) cont.add(b.root);
      layer.initial(lobby.nav);
    } else if (champion === null) {
      const note = text(this, width / 2, py + ph - 34, 'NEXT ROUND IN 4', 18, CSS.dim).setOrigin(0.5);
      cont.add(note);
      let left = 4;
      const ev = this.time.addEvent({
        delay: 1000, repeat: 3, callback: () => {
          left--;
          note.setText(`NEXT ROUND IN ${Math.max(0, left)}`);
          if (left <= 0) this.play.nextBattleRound(next);
        },
      });
      cont.once('destroy', () => ev.remove());
      // A press goes on at once.
      const layer = NavLayer.modal(this, cont, { armMs: 900, back: () => this.play.nextBattleRound(next), start: () => this.play.nextBattleRound(next) });
      const go = button(this, width / 2, py + ph - 76, 220, 44, 'NEXT ROUND', () => this.play.nextBattleRound(next), { size: 18 });
      cont.add(go.root);
      layer.initial(go.nav);
    } else {
      const layer = NavLayer.modal(this, cont, { armMs: 900 });
      const by = py + ph - 46;
      const bw = Math.min(170, (pw - 60) / 3);
      const again = button(this, width / 2 - bw - 12, by, bw, 50, 'REMATCH', () => this.play.rematch(), { size: 17 });
      const setup = button(this, width / 2, by, bw, 50, 'SETUP', () => this.quit('BattleSetup'), { size: 17 });
      const menu = button(this, width / 2 + bw + 12, by, bw, 50, 'MAIN MENU', () => this.quit('Title'), { size: 17 });
      for (const b of [again, setup, menu]) cont.add(b.root);
      layer.initial(again.nav);
    }
    this.overlay = cont;
  }

  /** A match's end card, online: back to the lobby, or ranked, on to the next match. */
  private onwards(x: number, y: number, w: number, h: number): Button {
    return this.play.online?.ranked
      ? button(this, x, y, w, h, 'PLAY AGAIN', () => this.play.nextRanked(), { size: 17 })
      : button(this, x, y, w, h, 'BACK TO LOBBY', () => this.play.leaveOnline('lobby'), { size: 17 });
  }

  /** Ranked: what the match did to our Nova Rating, as soon as the server says. */
  private ratingLine(cont: Phaser.GameObjects.Container, y: number): void {
    const t = text(this, this.scale.width / 2, y, '', 22, CSS.dim, { title: true }).setOrigin(0.5);
    const under = text(this, this.scale.width / 2, y + 24, '', 13, CSS.dim).setOrigin(0.5);
    cont.add([t, under]);
    let shown = '';
    const show = () => {
      const r = ctx().net?.report;
      const state = r?.state ?? 'void';
      if (state === shown) return;
      shown = state;
      if (r && state === 'done') {
        const by = r.after - r.before;
        const [was, now] = [tierOf(r.before), tierOf(r.after)];
        t.setText(`NOVA RATING ${r.after}  (${by >= 0 ? '+' : ''}${by})`).setColor(by > 0 ? CSS.lime : by < 0 ? CSS.red : CSS.ink);
        under.setText(was === now ? now.name : now.from > was.from ? `UP TO ${now.name}!` : `DOWN TO ${now.name}`).setColor(now.color);
        if (now.from > was.from) this.tweens.add({ targets: under, scale: 1.35, duration: 260, yoyo: true, repeat: 2 });
        return;
      }
      t.setText(state === 'void' ? "THIS MATCH DIDN'T COUNT" : 'NOVA RATING...').setColor(CSS.dim);
      under.setText(state === 'void' ? "The players' games didn't agree on how it ended, or not everyone was in it."
        : state === 'offline' ? "The rating server can't be reached just now: still trying." : "Waiting for everyone's game to say how it ended.").setColor(CSS.dim);
    };
    show();
    const ev = this.time.addEvent({ delay: 150, loop: true, callback: show });
    cont.once('destroy', () => ev.remove());
  }

  /** Online: the round card's countdown (the game's clock). */
  private roundNote: Phaser.GameObjects.Text | null = null;
  /** Online: the connection, top right, and who the game is waiting for. */
  private netText: Phaser.GameObjects.Text | null = null;
  private waitText: Phaser.GameObjects.Text | null = null;
  private stalledFor = 0;
  private netShown = '';

  /**
   * Online, every frame: the worst ping (green, yellow, red), the round card's countdown, and after a moment of
   * waiting, whose inputs the game is waiting for.
   */
  netStatus(om: OnlineMatch, stalled: boolean): void {
    const { width, height } = this.scale;
    // The round's opening count over (the game's: every PC on the same frame): GO!
    if (this.countCard && (om.game.state.ready <= 0 || om.game.state.phase !== 'play')) {
      this.countCard.destroy();
      this.countCard = null;
      this.go();
    }
    const st = om.stats();
    const worst = st.pings.length ? Math.max(...st.pings.map((p) => p.rtt)) : 0;
    const label = st.pings.length ? `PING ${Math.round(worst)} MS` : 'ONLINE';
    // Left of the pause button, in the top bar.
    const right = width - 70 - Math.max(0, ctx().services.readSafeArea().right);
    if (!this.netText) this.netText = text(this, right, 8, '', 13, CSS.dim).setOrigin(1, 0).setDepth(50).setScrollFactor(0);
    this.netText.setX(right);
    if (label !== this.netShown) {
      this.netShown = label;
      this.netText.setText(label).setColor(worst > 200 ? CSS.red : worst > 110 ? CSS.gold : CSS.lime);
    }
    const card = om.card;
    if (this.roundNote && card) this.roundNote.setText(`NEXT ROUND IN ${Math.max(1, Math.ceil(card.left))}`);
    this.stalledFor = stalled ? this.stalledFor + this.game.loop.delta : 0;
    const waiting = this.stalledFor > 250 && st.waitingFor.length > 0;
    if (waiting && !this.waitText) {
      this.waitText = text(this, width / 2, height * 0.3, '', 22, CSS.gold, { title: true }).setOrigin(0.5).setDepth(60);
      this.tweens.add({ targets: this.waitText, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
    }
    if (this.waitText) {
      this.waitText.setVisible(waiting);
      // Who, and how long until the match goes on without them (their cadets standing, waiting for them).
      const left = Math.ceil(st.goesOnIn / 1000);
      if (waiting) this.waitText.setText(`WAITING FOR ${st.waitingFor.map((id) => om.nameOf(id)).join(', ')}...${left > 0 ? `  ${left}` : ''}`);
    }
    // Just in (watching this round): when you play (owner, 2026-12-18: people join a match that's on).
    const run = om.mode === 'survival';
    const me = this.play.world.players[om.mySeat];
    const down = run && !!me?.downed && !om.over;
    const watching = (om.mySeat < 0 && !om.over && !om.card) || down;
    if (watching && !this.watchText) {
      this.watchText = text(this, width / 2, height - 46, '', 22, CSS.cyan, { title: true }).setOrigin(0.5).setDepth(60);
      this.tweens.add({ targets: this.watchText, alpha: 0.5, duration: 800, yoyo: true, repeat: -1 });
    }
    if (this.watchText) {
      this.watchText.setVisible(watching).setPosition(width / 2, height - 46);
      if (watching) this.watchText.setText(down ? "YOU'RE DOWN: A TEAMMATE BESIDE YOU BRINGS YOU BACK" : run ? (om.seatComing ? 'JOINING THE RUN...' : 'WATCHING: EVERY PLACE IS TAKEN') : om.seatComing ? "YOU'RE IN! YOU PLAY FROM THE NEXT ROUND" : 'WATCHING: EVERY SEAT IS TAKEN');
    }
  }

  private watchText: Phaser.GameObjects.Text | null = null;

  private drawIcon(_g: Phaser.GameObjects.Graphics, _id: string, x: number, y: number): void {
    if (!this.hpIcon) this.hpIcon = this.add.image(x, y, 'icon_hp').setScale(0.55);
    this.hpIcon.setPosition(x, y);
  }
  private hpIcon: Phaser.GameObjects.Image | null = null;
  private goldImg: Phaser.GameObjects.Image | null = null;
  private goldIcon(x: number, y: number): void {
    if (!this.goldImg) this.goldImg = this.add.image(x, y, 'icon_gold').setScale(0.55);
    this.goldImg.setPosition(x, y);
  }

  private drawTouch(): void {
    if (!this.touch) return;
    const sg = this.stickG;
    sg.clear();
    if (this.stickId !== null) {
      const r = 70 * ctx().progress.settings.stick;
      sg.fillStyle(0x0b1230, 0.35);
      sg.fillCircle(this.stickBase.x, this.stickBase.y, r);
      sg.lineStyle(3, UI.cyan, 0.6);
      sg.strokeCircle(this.stickBase.x, this.stickBase.y, r);
      const dx = this.stickPos.x - this.stickBase.x;
      const dy = this.stickPos.y - this.stickBase.y;
      const len = Math.min(r, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      sg.fillStyle(UI.cyan, 0.55);
      sg.fillCircle(this.stickBase.x + Math.cos(a) * len, this.stickBase.y + Math.sin(a) * len, r * 0.42);
    }
    const bg = this.btnG;
    bg.clear();
    const p = this.play.world.player;
    for (const b of this.btns) {
      bg.fillStyle(0x0b1230, 0.45);
      bg.fillCircle(b.x, b.y, b.r);
      bg.lineStyle(3, b.kind === 'bomb' ? UI.magenta : UI.cyan, 0.8);
      bg.strokeCircle(b.x, b.y, b.r);
      if (b.kind === 'special') {
        if (p.holdT > 0) {
          bg.lineStyle(5, UI.red, 1);
          bg.beginPath();
          bg.arc(b.x, b.y, b.r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.holdT / 0.35));
          bg.strokePath();
        }
      }
    }
  }
}
