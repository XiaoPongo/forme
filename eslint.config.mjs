import coreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

/**
 * Flat ESLint config using eslint-config-next 16's native flat exports
 * (FlatCompat is no longer needed and crashes with ESLint 9.39+).
 */
const eslintConfig = [
  ...coreWebVitals,
  ...nextTypescript,
  {
    rules: {
      // Enforce the no-explicit-any quality bar; `unknown` + narrowing is used instead.
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "next-env.d.ts",
      "public/sw.js",
      "public/swe-worker*.js",
      "tests/e2e/fixtures/*.js",
      "scripts/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
];

export default eslintConfig;
