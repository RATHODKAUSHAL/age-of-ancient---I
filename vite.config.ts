import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  // Some tests play through many minutes of a village, which is slow on a busy computer.
  test: { testTimeout: 120_000 },
});
