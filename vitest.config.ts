import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html", "lcov", "json-summary"],
      thresholds: {
        "src/domain/{allocation,calendar}.ts": {
          lines: 100,
          branches: 100,
          functions: 100,
          statements: 100,
        },
        ...(process.env.TEST_DATABASE_URL
          ? { lines: 90, branches: 80, functions: 90, statements: 90 }
          : {}),
      },
    },
  },
});
