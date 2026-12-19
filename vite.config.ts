import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

/**
 * Which build this is: the version and the commit (online play: peers must run the very same game, or their games
 * would drift apart). A build from changed files says so.
 */
function buildId(): string {
  const version = (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version;
  try {
    const commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain -- src', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
    return `${version}+${commit}${dirty ? '.changed' : ''}`;
  } catch {
    return `${version}+unknown`;
  }
}

// Relative base: the desktop app serves the build from its own folder (app://bombernova/).
export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(buildId()) },
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
  server: {
    host: true,
    port: 5190,
    // The sound candidates and their raw pools (git-ignored, tens of thousands of files rewritten by the dev sound
    // scripts) are only served, never built: watching them kept the dev server busy on several cores.
    watch: { ignored: ['**/dev/sfx-raw/**', '**/dev/sfx-candidates/**', '**/dev-plans/**'] },
  },
});
