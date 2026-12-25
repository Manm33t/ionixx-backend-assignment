import tseslint from "typescript-eslint";

const adapters = ["config", "controllers", "docs", "middleware", "repositories", "routes", "validation"];
function boundary(layer, forbidden) {
  return {
    files: [`src/${layer}/**/*.ts`],
    rules: {
      "no-restricted-imports": ["error", {
        paths: ["express", "pg", "winston", "swagger-ui-express"],
        patterns: forbidden.map(name => `**/${name}/**`),
      }],
    },
  };
}

export default [
  ...tseslint.configs.recommended,
  boundary("services", adapters),
  boundary("domain", [...adapters, "services"]),
  boundary("helpers", [...adapters, "services", "domain"]),
];
