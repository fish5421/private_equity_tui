import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/helpers/env.ts"],
    globalSetup: ["tests/helpers/globalSetup.ts"],
    fileParallelism: false,
    poolOptions: {
      threads: {
        singleThread: true
      }
    },
    testTimeout: 20000,
    clearMocks: true
  }
});
