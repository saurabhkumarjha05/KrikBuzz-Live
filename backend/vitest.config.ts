import { defineConfig } from 'vitest/config'

// Integration tests run against a remote Neon database — remote latency and
// cold starts can exceed the 5s/10s defaults, so budgets are raised.
export default defineConfig({
  test: {
    testTimeout: 30000,
    hookTimeout: 30000,
  },
})
