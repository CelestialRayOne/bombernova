// Boot: wait for fonts, the platform (display mode, Steam) and the save, paint textures, then the title (or a
// debug level).
import Phaser from 'phaser';
import { defaultProgress } from '../../core/progress';
import { registerShared, registerTheme } from '../art/textures';
import { GameContext, getServices, setContext } from '../services';

export class BootScene extends Phaser.Scene {
  static readonly KEY = 'Boot';

  constructor() {
    super(BootScene.KEY);
  }

  create(): void {
    const sv = getServices();
    const { width, height } = this.scale;
    const t = this.add.text(width / 2, height / 2, 'LOADING…', { fontFamily: 'sans-serif', fontSize: '22px', color: '#3ee8ff' }).setOrigin(0.5);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    const fontsReady = fonts
      ? Promise.race([
        Promise.all([fonts.load('32px "Russo One"'), fonts.load('bold 20px "Chakra Petch"'), fonts.load('600 20px "Chakra Petch"')]),
        new Promise((r) => setTimeout(r, 2500)),
      ]).catch(() => {})
      : Promise.resolve();
    void Promise.all([fontsReady, sv.platform.init(), sv.save.load().catch(() => defaultProgress())]).then(([, , progress]) => {
      // Paint after a frame so the loading text shows.
      this.time.delayedCall(30, () => {
        registerShared(this);
        registerTheme(this, 'regular');
        setContext(new GameContext(sv, progress));
        t.destroy();
        const lv = sv.flags.level;
        if (lv && (sv.flags.debug || sv.dev)) this.scene.start('Play', { level: lv });
        else this.scene.start('Title');
      });
    });
  }
}
