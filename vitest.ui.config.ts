import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/ui/**/*.test.tsx"],
    setupFiles: ["tests/helpers/env.ts"],
    testTimeout: 10000,
    clearMocks: true,
    threads: false
  }
});
