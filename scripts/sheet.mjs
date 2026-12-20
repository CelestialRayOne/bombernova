/* global window */
// Dev helper: animation contact sheet of the cadet or a robot (dev server on 5190).
// Usage: node scripts/sheet.mjs <cadet|walker|laser|hunter|charger|phantom|splitter|mini> <out.png> [mode]
//   mode (cadet): walk (default) | idle | fidget | death | kick | won | tub (sitting down in a trench, 0 to 1). Robots: walk | attack | idle.
// Rows: facing down, up, right. Columns: 8 phases of the cycle (or 8 moments of a one-off animation).
import { chromium } from '@playwright/test';

const [what = 'cadet', out = 'test-results/sheet.png', mode = 'walk'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5190/?debug=1');
await page.waitForFunction(() => window.__game?.game.scene.isActive('Title'), null, { timeout: 30000 });
await page.evaluate(({ what, mode }) => {
  const g = window.__game;
  const sc = g.game.scene.getScene('Title');
  sc.scene.pause();
  sc.add.rectangle(0, 0, 4000, 4000, 0x1d3b6b).setOrigin(0).setDepth(1e5);
  const dirs = [2, 0, 1];
  const N = 8;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < N; col++) {
      const x = 90 + col * 150;
      const y = 200 + row * 220;
      sc.add.rectangle(x, y + 4, 140, 2, 0x6fa0ff, 0.5).setDepth(1e5 + 1);
      const k = col / N;
      if (what === 'cadet') {
        const rig = new g.rigs.CadetRig(sc);
        rig.root.setPosition(x, y).setDepth(1e5 + 2).setScale(1.4);
        rig.base = 1.4;
        const pose = { dir: dirs[row], moving: mode === 'walk', anim: k / 1.7, kick: 0, flash: 0, ghost: false, dead: false, deadT: 0, won: false, wonT: 0, time: k * 3 };
        if (mode === 'kick') pose.kick = 0.3 * (1 - k);
        if (mode === 'won') { pose.won = true; pose.wonT = k * 0.8; }
        if (mode === 'tub') { pose.moving = false; pose.tub = Math.min(1, col / (N - 2)); }
        if (mode === 'death') {
          pose.dead = true;
          for (let t = 0; t <= k * 2.4; t += 1 / 60) { pose.deadT = t; rig.root.setPosition(x, y); rig.update(pose); }
        } else if (mode === 'fidget') {
          // Stand still for a while: each column is a later moment (idle routines).
          const end = 3 + col * 3.1 + row * 0.9;
          for (let t = 0; t <= end; t += 1 / 30) { pose.time = t; rig.update(pose); }
        } else rig.update(pose);
      } else {
        const rig = new g.rigs.RobotRig(sc, what);
        rig.root.setPosition(x, y).setDepth(1e5 + 2);
        rig.base = 1.4;
        const r = { kind: what, x: 0, y: 0, tx: 1, ty: 0, dir: dirs[row], state: mode === 'attack' ? 'attack' : 'walk', anim: k / 1.8, awake: true, alert: 1, flash: 0, slowed: 0, timer: mode === 'attack' ? 0.22 * (1 - k) : 0, id: 1, meleeCd: 0 };
        if (mode === 'idle') { r.tx = 0; }
        rig.update(r, k * 2, false, { x: row === 2 ? 1 : 0, y: row === 0 ? 1 : row === 1 ? -1 : 0 });
      }
    }
  }
}, { what, mode });
await page.waitForTimeout(400);
await page.screenshot({ path: out });
await browser.close();
