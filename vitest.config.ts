import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    reporters: 'default',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts'],
      reportsDirectory: 'coverage',
      reporter: ['text-summary'],
      // Ratchet only: thresholds sit just under the measured baseline and must
      // never be lowered without a recorded reason in docs/testing.md.
      thresholds: {
        statements: 68.9,
        branches: 56.9,
        functions: 61.6,
        lines: 71.5,
      },
    },
  },
})
