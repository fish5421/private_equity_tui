import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/e2e/**/*.test.ts"],
    setupFiles: ["tests/helpers/env.ts"],
    testTimeout: 20000,
    clearMocks: true,
    threads: false
  }
});
