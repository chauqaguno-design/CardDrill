import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'happy-dom',
    globals: true,
    testTimeout: 20000,
    include: ['tests/**/*.test.ts', 'tests/**/*.spec.ts', 'tests/**/*.test.js'],
  },
})
