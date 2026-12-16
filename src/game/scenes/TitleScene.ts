// Title and main menu (owner, 2026-12-15: PLAY, SETTINGS, CREDITS, QUIT). The world (owner, 2026-12-16): no space
// grid but a real place, a rooftop of a futuristic outpost at dusk. The blue cadet stands leaning on a pillar, ankles
// crossed, a bomb digistructing on his palm; its fuse burns down and he tosses it back over his shoulder into the
// valley, where it goes off in a nuclear blast among a patrol of robots (src/game/view/titleShow.ts). The logo drops
// in with its lit bomb and the menu slides in on the left. Typing the testing cheat here (src/game/cheat.ts) opens
// every level and maxes everything, or puts the save back.
import Phaser from 'phaser';
import { toggleCheat } from '../../core/progress';
import { registerTitleArt, registerTitleBackdrop } from '../art/textures';
import { TITLE_LAYOUT } from '../art/titleWorld';
import { CSS, GAME_TITLE, UI } from '../config';
import { NavLayer } from '../nav';
import { ctx } from '../services';
import { button, formatGold, text } from '../ui';
import { TitleShow } from '../view/titleShow';

export class TitleScene extends Phaser.Scene {
  static readonly KEY = 'Title';
  /** The logo drops in only the first time the title is shown. */
  private static introduced = false;
  /** A line under the menu for a few seconds (the cheat switched on or off), kept across the restart. */
  private static notice: { text: string; until: number } | null = null;
  /** The show (for the tests). */
  show: TitleShow | null = null;

  constructor() {
    super(TitleScene.KEY);
  }

  create(): void {
    const c = ctx();
    c.music('musicMenu');
    const build = () => this.scene.restart();
    this.draw();
    this.scale.on('resize', build);
    // The testing cheat (owner): on, or back to the save as it was; the menu redraws to show it.
    const onCheat = () => {
      const on = toggleCheat(c.progress);
      c.commit();
      c.sfx(on ? 'powerup' : 'uiClick');
      TitleScene.notice = {
        text: on ? 'CHEAT ON  ·  EVERY LEVEL OPEN  ·  EVERYTHING MAXED' : 'CHEAT OFF  ·  YOUR OWN SAVE IS BACK',
        until: this.game.loop.time + 3500,
      };
      this.scene.restart();
    };
    this.game.events.on('cheat', onCheat);
    this.events.once('shutdown', () => {
      this.scale.off('resize', build);
      this.game.events.off('cheat', onCheat);
    });
  }

  private draw(): void {
    const c = ctx();
    const { width, height } = this.scale;
    this.world(width, height);

    // Logo, over the menu on the left: drops in the first time, then breathes; a lit bomb hangs off its end.
    const colX = Math.max(width * 0.27, 230);
    const size = Math.min(76, width * 0.058, height * 0.11);
    const logoY = height * 0.15;
    const title = text(this, colX, logoY, GAME_TITLE.toUpperCase(), size, CSS.ink, { title: true }).setOrigin(0.5).setDepth(20);
    title.setShadow(0, 6, '#ff3fa4', 0, true, true);
    title.setStroke('#0b0f2a', 14);
    const bomb = this.add.image(colX + title.width / 2 + size * 0.55, logoY - size * 0.1, 'bomb_normal').setScale(size / 80).setDepth(20);
    const fuse = this.add.graphics().setDepth(20);
    const spark = this.add.image(0, 0, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(20);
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
    const by = height * 0.38;
    const bw = Math.min(320, width * 0.3);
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
    const step = Math.min(66, (height * 0.86 - by - 62) / (items.length + 0.5));
    // The same gap under PLAY as between the other buttons (owner: it had a little more).
    const bh = Math.min(54, step - 10);
    const first = by + 31 + (step - bh) + bh / 2;
    const buttons = [
      button(this, colX, by, bw, 62, 'PLAY', () => this.scene.start('Menu', { menu: 'play' }), { accent: UI.lime, size: 26 }),
      ...items.map(([label, fn, accent], i) => button(this, colX, first + i * step, bw, bh, label, fn, { accent })),
    ];
    layer.initial(buttons[0]!.nav);
    // Buttons slide in one after another.
    buttons.forEach((btn, i) => {
      btn.root.setDepth(20);
      const y = btn.root.y;
      btn.root.setAlpha(0).setY(y + 30);
      this.tweens.add({ targets: btn.root, alpha: 1, y, duration: 380, delay: 250 + i * 90, ease: 'Back.easeOut' });
    });
    // The main button gently pulses so it is obvious where to start.
    this.tweens.add({ targets: buttons[0]!.root, scale: 1.04, duration: 700, delay: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    // Progress strip.
    const owned = p.owned.length;
    const stats = `${formatGold(p.gold)} scraps   ·   ${p.cleared.length}/150 levels   ·   ${owned}/12 specials${p.cheat ? '   ·   CHEAT ON' : ''}`;
    text(this, 20, height - 34, stats, 18, CSS.gold).setDepth(20);
    const note = TitleScene.notice;
    if (note && note.until > this.game.loop.time) {
      const msg = text(this, colX, first + items.length * step + 10, note.text, 16, CSS.gold, { title: true }).setOrigin(0.5, 0).setDepth(20);
      msg.setStroke('#0b0f2a', 6);
      this.tweens.add({ targets: msg, alpha: 0, delay: Math.max(0, note.until - this.game.loop.time - 600), duration: 600 });
    }
    const steam = platform.steam();
    text(this, width - 20, height - 34, steam.running && steam.name ? `${steam.name}  ·  v0.1` : 'v0.1', 14, CSS.dim).setOrigin(1, 0).setDepth(20);
  }

  /**
   * The rooftop at dusk. Depths: 0 sky and valley, 1 stars, 2 the blast, 2.5 the robot patrol, 4 the parapet and
   * floor, 5 props and the pillar, 6 steam, 7 the bomb in flight, 8 the cadet, 9 the flash; the menu is above
   * everything (20).
   */
  private world(width: number, height: number): void {
    const c = ctx();
    registerTitleArt(this);
    const hz = height * TITLE_LAYOUT.horizon;
    const wallTop = height * TITLE_LAYOUT.wallTop;
    const wallBottom = height * TITLE_LAYOUT.wallBottom;
    // He stands on the deck in front of the parapet, his helmet against the low sun.
    const cadetX = width * 0.71;
    const feetY = height * 0.905;
    const scale = (height * 0.47) / 124;
    const { far, near } = registerTitleBackdrop(this, width, height, cadetX - width * 0.02);
    this.add.image(0, 0, far).setOrigin(0).setDepth(0);
    this.add.image(0, 0, near).setOrigin(0).setDepth(4);
    // Stars twinkling high up, and the odd shooting star.
    const stars = Array.from({ length: 34 }, (_, i) => this.add.image(((i * 7919) % 1000) / 1000 * width, ((i * 104729) % 1000) / 1000 * hz * 0.55, 'spark')
      .setBlendMode(Phaser.BlendModes.ADD).setScale(0.16 + ((i * 31) % 10) / 40).setDepth(1));
    const shooting = this.add.rectangle(0, 0, 90, 2, 0xffffff, 0.9).setOrigin(1, 0.5).setRotation(0.42).setDepth(1).setVisible(false);
    // The antenna on the parapet, its warning light blinking.
    const antenna = this.add.image(width * 0.43, wallTop + height * 0.006, 'title_antenna').setOrigin(0.5, 1).setScale((height * 0.2) / 320).setDepth(5);
    const beacon = this.add.image(antenna.x, antenna.y - height * 0.2 * 0.93, 'dot_pink').setBlendMode(Phaser.BlendModes.ADD).setScale(height / 1000).setDepth(5);
    // The pillar he leans on (owner), its left face at his shoulder, standing on the deck beside him.
    const ps = (feetY - height * 0.14) / 860;
    const pillarX = cadetX + 39 * scale - 260 * 0.13 * ps;
    const pillarBase = feetY + 3 * scale;
    const shade = this.add.graphics().setDepth(5);
    shade.fillStyle(0x05060f, 0.45).fillEllipse(pillarX + 130 * ps, pillarBase - 2, 300 * ps, 34 * ps);
    this.add.image(pillarX, pillarBase, 'title_pillar').setOrigin(0, 1).setScale(ps).setDepth(5);
    const pillarLight = this.add.image(pillarX + 130 * ps, pillarBase - 860 * ps + 0.037 * 860 * ps, 'dot_pink')
      .setBlendMode(Phaser.BlendModes.ADD).setScale(height / 700).setDepth(5);
    // Supply crates by the wall, past the pillar.
    const crateW = (height * 0.23) / 300 * 320;
    this.add.image(pillarX + 260 * ps + crateW * 0.38, wallBottom + height * 0.115, 'title_crates').setOrigin(0.5, 1).setScale((height * 0.23) / 300).setDepth(5);
    // A vent in the floor letting off steam, between the menu and the cadet.
    const ventX = width * 0.57;
    const ventY = wallBottom + height * 0.05;
    const vent = this.add.graphics().setDepth(5);
    vent.fillStyle(0x0b0f20, 1).fillEllipse(ventX, ventY, height * 0.07, height * 0.018);
    vent.lineStyle(2, 0x56628c, 1).strokeEllipse(ventX, ventY, height * 0.07, height * 0.018);
    const steam = Array.from({ length: 8 }, () => this.add.image(ventX, ventY, 'smoke').setDepth(6).setTint(0xb8b0d8));

    const show = new TitleShow(this, {
      x: cadetX,
      y: feetY,
      scale,
      horizon: hz,
      arc: height * 0.42,
      landX: width * 0.535,
      landY: hz + (wallTop - hz) * 0.42,
      blast: height * 0.03,
      bot: height * 0.045,
      depthBlast: 2,
      depthBots: 2.5,
      depthFlight: 7,
      depthCadet: 8,
      depthFlash: 9,
    }, (id, vol, rate) => c.sfx(id, rate === undefined ? { vol } : { vol, rate }));
    this.show = show;

    const onUpdate = () => {
      const t = this.game.loop.time / 1000;
      show.update(t);
      stars.forEach((s, i) => s.setAlpha(0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + (i % 7) * 0.23) + i))));
      beacon.setAlpha(Math.sin(t * 3.1) > 0.55 ? 1 : 0.15);
      pillarLight.setAlpha(Math.sin(t * 2.3 + 1.7) > 0.4 ? 1 : 0.2);
      // A shooting star every few seconds.
      const sk = (t % 5.3) / 0.65;
      if (sk < 1) {
        const n = Math.floor(t / 5.3);
        const x0 = width * (0.15 + ((n * 0.37) % 0.6));
        const y0 = hz * (0.08 + ((n * 0.23) % 0.25));
        shooting.setVisible(true).setPosition(x0 + sk * 260, y0 + sk * 112).setAlpha(1 - sk);
      } else shooting.setVisible(false);
      steam.forEach((p, i) => {
        const a = ((t * 0.55 + i / steam.length) % 1);
        p.setPosition(ventX + Math.sin(a * 4 + i) * height * 0.012 + a * height * 0.02, ventY - a * height * 0.16)
          .setScale((height * (0.02 + a * 0.06)) / 64).setAlpha(0.32 * Math.sin(a * Math.PI));
      });
    };
    onUpdate();
    this.events.on('update', onUpdate);
    this.events.once('shutdown', () => this.events.off('update', onUpdate));
  }
}
