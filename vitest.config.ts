import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The desktop app's main-process code is CommonJS TypeScript (.cts): transform it like the rest.
  oxc: { include: /\.([cm]?ts|[jt]sx)$/ },
  test: {
    include: ['src/**/*.test.ts', 'dev/**/*.test.ts', 'electron/**/*.test.mts', 'server/**/*.test.ts'],
    environment: 'node',
  },
});
