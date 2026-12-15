// Title and main menu (owner, 2026-12-15: PLAY, SETTINGS, CREDITS, QUIT): a dropping logo with a lit bomb, a ringed
// planet and shooting stars, the cadet bombing its way through the chasing robot army, and the menu sliding in.
import Phaser from 'phaser';
import type { Dir, RobotKind } from '../../core/types';
import type { Robot } from '../../core/world';
import { CSS, GAME_TITLE, UI } from '../config';
import { NavLayer } from '../nav';
import { ctx } from '../services';
import { button, formatGold, menuBackdrop, text } from '../ui';
import { CadetRig, RobotRig } from '../view/rigs';

export class TitleScene extends Phaser.Scene {
  static readonly KEY = 'Title';
  /** The logo drops in only the first time the title is shown. */
  private static introduced = false;

  constructor() {
    super(TitleScene.KEY);
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const build = () => this.scene.restart();
    this.draw();
    this.scale.on('resize', build);
    this.events.once('shutdown', () => this.scale.off('resize', build));
  }

  private draw(): void {
    const c = ctx();
    const { width, height } = this.scale;
    menuBackdrop(this);
    this.sky(width, height);
    this.parade(width, height);

    // Logo: drops in the first time, then breathes; a lit bomb hangs off the end with a fizzing fuse.
    const size = Math.min(96, width * 0.085);
    const logoY = height * 0.2;
    const title = text(this, width / 2, logoY, GAME_TITLE.toUpperCase(), size, CSS.ink, { title: true }).setOrigin(0.5);
    title.setShadow(0, 6, '#ff3fa4', 0, true, true);
    title.setStroke('#0b0f2a', 14);
    const bomb = this.add.image(width / 2 + title.width / 2 + size * 0.55, logoY - size * 0.1, 'bomb_normal').setScale(size / 80);
    const fuse = this.add.graphics();
    const spark = this.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD);
    if (!TitleScene.introduced) {
      TitleScene.introduced = true;
      title.y = -120;
      bomb.y = -160;
      this.tweens.add({ targets: title, y: logoY, duration: 900, ease: 'Bounce.easeOut' });
      this.tweens.add({ targets: bomb, y: logoY - size * 0.1, duration: 1100, delay: 250, ease: 'Bounce.easeOut' });
    }
    this.tweens.add({ targets: title, scale: 1.04, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const fizz = () => {
      const t = this.game.loop.time / 1000;
      bomb.rotation = Math.sin(t * 2.2) * 0.12;
      const s = bomb.scale;
      // Fuse tip: up and to the right of the bomb's collar.
      const rot = (x: number, y: number) => [bomb.x + x * s * Math.cos(bomb.rotation) - y * s * Math.sin(bomb.rotation),
        bomb.y + x * s * Math.sin(bomb.rotation) + y * s * Math.cos(bomb.rotation)] as const;
      const [x0, y0] = rot(0, -31);
      const [x1, y1] = rot(2, -45);
      const [x2, y2] = rot(16, -50);
      fuse.clear().lineStyle(5 * s, 0x0b0d1c, 1).beginPath().moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).strokePath();
      fuse.lineStyle(2.6 * s, 0xb38a5a, 1).beginPath().moveTo(x0, y0).lineTo(x1, y1).lineTo(x2, y2).strokePath();
      spark.setPosition(x2, y2).setScale(0.6 + Math.random() * 0.7).setAngle(Math.random() * 360);
    };
    this.events.on('update', fizz);
    this.events.once('shutdown', () => this.events.off('update', fizz));

    const p = c.progress;
    const platform = c.services.platform;
    const bx = width / 2;
    const by = height * 0.4;
    const bw = Math.min(320, width * 0.4);
    // Keys and controllers move through the menu (round and round); Enter or A on PLAY.
    const layer = new NavLayer(this, { wrap: true });
    const items: [string, () => void, number][] = [
      ['SETTINGS', () => {
        this.scene.launch('Settings', { returnTo: TitleScene.KEY });
        this.scene.bringToTop('Settings');
        this.scene.pause();
        this.scene.get('Settings').events.once('closed', () => this.scene.resume());
      }, UI.cyan],
      ['CREDITS', () => this.scene.start('Credits'), UI.cyan],
    ];
    // The desktop app can close itself; a browser tab can't.
    if (platform.canQuit) items.push(['QUIT', () => platform.quit(), UI.red]);
    const step = Math.min(66, (height * 0.88 - by - 62) / (items.length + 0.5));
    const buttons = [
      button(this, bx, by, bw, 62, 'PLAY', () => this.scene.start('Menu', { menu: 'play' }), { accent: UI.lime, size: 26 }),
      ...items.map(([label, fn, accent], i) => button(this, bx, by + 74 + i * step, bw, Math.min(54, step - 10), label, fn, { accent })),
    ];
    layer.initial(buttons[0]!.nav);
    // UI above the parade (robots respawn every lap, so draw order alone is not enough).
    title.setDepth(10);
    bomb.setDepth(10);
    fuse.setDepth(10);
    spark.setDepth(10);
    // Buttons slide in one after another.
    buttons.forEach((btn, i) => {
      btn.root.setDepth(10);
      const y = btn.root.y;
      btn.root.setAlpha(0).setY(y + 30);
      this.tweens.add({ targets: btn.root, alpha: 1, y, duration: 380, delay: 250 + i * 90, ease: 'Back.easeOut' });
    });
    // The main button gently pulses so it is obvious where to start.
    this.tweens.add({ targets: buttons[0]!.root, scale: 1.04, duration: 700, delay: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // Progress strip.
    const owned = p.owned.length;
    const stats = `${formatGold(p.gold)} scraps   ·   ${p.cleared.length}/150 levels   ·   ${owned}/12 specials`;
    text(this, 20, height - 34, stats, 18, CSS.gold);
    const steam = platform.steam();
    text(this, width - 20, height - 34, steam.running && steam.name ? `${steam.name}  ·  v0.1` : 'v0.1', 14, CSS.mute).setOrigin(1, 0);
  }

  /** A ringed planet, twinkling stars and the odd shooting star behind everything. */
  private sky(width: number, height: number): void {
    const g = this.add.graphics();
    const px = width * 0.12;
    const py = height * 0.42;
    const r = Math.min(width, height) * 0.13;
    for (let k = 6; k >= 1; k--) {
      g.fillStyle(0xff3fa4, 0.025 * k);
      g.fillCircle(px, py, r + k * 10);
    }
    g.fillStyle(0x3a1a6e, 1).fillCircle(px, py, r);
    g.fillStyle(0x5a2a9c, 1).fillCircle(px - r * 0.18, py - r * 0.18, r * 0.82);
    g.fillStyle(0x7a3cc8, 0.8).fillCircle(px - r * 0.38, py - r * 0.38, r * 0.45);
    const ring = this.add.graphics();
    ring.lineStyle(5, 0x3ee8ff, 0.55).strokeEllipse(px, py, r * 3.1, r * 0.75);
    ring.lineStyle(2, 0xffffff, 0.35).strokeEllipse(px, py, r * 3.4, r * 0.86);
    ring.setRotation(-0.25);
    ring.setPosition(px * (1 - Math.cos(-0.25)) + py * Math.sin(-0.25), py * (1 - Math.cos(-0.25)) - px * Math.sin(-0.25));
    this.tweens.add({ targets: [g, ring], y: '+=8', duration: 3200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const stars = Array.from({ length: 28 }, () => this.add.image(Math.random() * width, Math.random() * height * 0.62, 'spark')
      .setBlendMode(Phaser.BlendModes.ADD).setScale(0.2 + Math.random() * 0.35));
    stars.forEach((st, i) => this.tweens.add({ targets: st, alpha: 0.15, duration: 600 + (i % 7) * 260, yoyo: true, repeat: -1, delay: i * 97 }));
    const shoot = () => {
      const x0 = Math.random() * width * 0.8 + width * 0.1;
      const y0 = Math.random() * height * 0.3;
      const line = this.add.rectangle(x0, y0, 90, 3, 0xffffff, 0.9).setRotation(0.45).setOrigin(1, 0.5);
      this.tweens.add({ targets: line, x: x0 + 260, y: y0 + 120, alpha: 0, duration: 650, ease: 'Quad.easeIn', onComplete: () => line.destroy() });
    };
    this.time.addEvent({ delay: 2600, loop: true, callback: shoot });
  }

  /**
   * The cadet runs along the floor with the robot army on its heels, dropping bombs as it goes. Robots caught in a
   * blast burst into pieces; the whole squad is back on the next lap.
   */
  private parade(width: number, height: number): void {
    const groundY = height * 0.9;
    // Smaller on short (phone) screens so the parade stays on the floor under the menu.
    const k = Phaser.Math.Clamp(height / 720, 0.55, 1.2);
    const cadet = new CadetRig(this);
    cadet.base = 1.1 * k;
    const kinds: RobotKind[] = ['walker', 'hunter', 'laser', 'charger', 'phantom', 'splitter'];
    const mk = (kind: RobotKind) => {
      const rig = new RobotRig(this, kind);
      rig.base = 0.95 * k;
      return rig;
    };
    let bots: (RobotRig | null)[] = kinds.map(mk);
    let dying: RobotRig[] = [];
    let bombs: { img: Phaser.GameObjects.Image; t0: number }[] = [];
    const speed = 150;
    const span = width + 900;
    let lap = -1;
    let lastDrop = 0;
    let last = this.game.loop.time / 1000;
    // Game clock: coming back to the title continues the parade instead of restarting it.
    const onUpdate = () => {
      const t = this.game.loop.time / 1000;
      const dt = Math.min(0.1, t - last);
      last = t;
      const pos = t * speed;
      const thisLap = Math.floor(pos / span);
      const cx = (pos % span) - 150;
      if (thisLap !== lap) {
        // New lap: everyone's back.
        lap = thisLap;
        bots.forEach((b) => b?.destroy());
        bots = kinds.map(mk);
        for (const b of bombs) b.img.destroy();
        bombs = [];
        lastDrop = t;
      }
      cadet.root.setPosition(cx, groundY);
      cadet.update({ dir: 1 as Dir, moving: true, anim: t * 1.4, kick: 0, flash: 0, ghost: false, dead: false, deadT: 0, won: false, wonT: 0, time: t });
      // Drop a bomb every couple of seconds while on screen.
      if (t - lastDrop > 2.1 && cx > 80 && cx < width - 40) {
        lastDrop = t;
        const img = this.add.image(cx - 20 * k, groundY - 30 * k, 'bomb_normal').setScale(0.75 * k);
        bombs.push({ img, t0: t });
      }
      for (const b of bombs) {
        const age = t - b.t0;
        b.img.setScale(0.75 * k * (1 + Math.sin(age * (8 + age * 10)) * 0.06));
        if (age > 1.3) {
          this.blast(b.img.x, b.img.y);
          bots.forEach((bot, i) => {
            if (bot && Math.abs(bot.root.x - b.img.x) < 85 * k) {
              bot.startDeath();
              dying.push(bot);
              bots[i] = null;
            }
          });
          b.img.destroy();
        }
      }
      bombs = bombs.filter((b) => b.img.active);
      bots.forEach((b, i) => {
        if (!b) return;
        const bx = cx - 150 * k - i * 115 * k;
        b.root.setPosition(bx, groundY + (i % 2) * 8 * k);
        const fake = { kind: b.kind, x: 0, y: 0, tx: 1, ty: 0, dir: 1, state: 'walk', anim: t + i, awake: true, alert: 1, flash: 0, slowed: 0, timer: 0, id: i, meleeCd: 0 } as unknown as Robot;
        b.update(fake, t, false, { x: 1, y: 0 });
      });
      dying = dying.filter((d) => {
        const alive = d.updateDeath(dt, () => {});
        if (!alive) d.destroy();
        return alive;
      });
    };
    this.events.on('update', onUpdate);
    this.events.once('shutdown', () => this.events.off('update', onUpdate));
  }

  private blast(x: number, y: number): void {
    const flash = this.add.image(x, y, 'puff').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb02e).setScale(1.6);
    this.tweens.add({ targets: flash, scale: 4, alpha: 0, duration: 320, onComplete: () => flash.destroy() });
    const ring = this.add.image(x, y, 'shock').setScale(0.3).setAlpha(0.8);
    this.tweens.add({ targets: ring, scale: 2, alpha: 0, duration: 380, onComplete: () => ring.destroy() });
    for (let k = 0; k < 10; k++) {
      const sp = this.add.image(x, y, 'spark').setBlendMode(Phaser.BlendModes.ADD).setScale(0.5 + Math.random() * 0.5);
      const a = Math.random() * Math.PI * 2;
      const d = 40 + Math.random() * 70;
      this.tweens.add({ targets: sp, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.6 - 20, alpha: 0, duration: 450 + Math.random() * 250, onComplete: () => sp.destroy() });
    }
    this.cameras.main.shake(140, 0.004);
    ctx().sfx('explode', { vol: 0.35 });
  }
}
