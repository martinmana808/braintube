import { defineConfig } from 'vitest/config';

// Kept separate from vite.config.js so tests never depend on the app build setup.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
  },
});
