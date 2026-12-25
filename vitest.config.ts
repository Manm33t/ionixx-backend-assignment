import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "html", "lcov", "json-summary"],
      reportOnFailure: true,
      thresholds: {
        "src/domain/{allocation,calendar}.ts": {
          lines: 100,
          branches: 100,
          functions: 100,
          statements: 100,
        },
        ...(process.env.GITHUB_ACTIONS === "true" ||
        process.env.TEST_DATABASE_URL
          ? { lines: 85, branches: 85, functions: 85, statements: 85 }
          : {}),
      },
    },
  },
});
