/* global fetch, setTimeout */
// `npm run desktop:dev`: the desktop app on top of the Vite dev server (hot reload). Starts Vite on port 5190 (or
// reuses one already running there), opens Electron on it, and stops Vite again when the app closes.
import { spawn } from 'node:child_process';

const URL = 'http://localhost:5190/';

async function up() {
  try {
    const r = await fetch(URL);
    return r.ok;
  } catch {
    return false;
  }
}

let vite = null;
if (!(await up())) {
  vite = spawn('npx', ['vite', '--port', '5190', '--strictPort'], { stdio: 'inherit', shell: true });
  for (let i = 0; i < 120 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
}
const app = spawn('npx', ['electron', '.'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, BOMBERNOVA_DEV_URL: URL },
});
app.on('exit', (code) => {
  vite?.kill();
  process.exit(code ?? 0);
});
