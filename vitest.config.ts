import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
  plugins: [sveltekit()],
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}'],
    coverage: {
      provider: 'v8',
      // Every module and component counts, also those without tests,
      // so the figure shows what is not covered.
      include: ['src/**/*.{ts,svelte}'],
      exclude: ['src/**/*.{test,spec}.{js,ts}'],
      reporter: ['text', ['text', { file: 'coverage.txt' }]],
      // Lower bounds; a change that lowers coverage below them fails CI.
      thresholds: { statements: 15, branches: 23, functions: 27, lines: 17 }
    }
  }
});
