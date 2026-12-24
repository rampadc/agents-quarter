import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

// Faults older than this config are counted in eslint-suppressions.json. New ones fail.
export default defineConfig(
  { ignores: ["dist/", "graphify-out/", "screenshots/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat["recommended-latest"],
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      eqeqeq: "error",
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "max-lines": ["error", { max: 400 }],
      "react-hooks/exhaustive-deps": "error",
      // Input cleaning strips control characters on purpose.
      "no-control-regex": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
      "@typescript-eslint/no-unused-expressions": ["error", { allowTernary: true }],
    },
  },
  {
    // Browser checks reach into window globals and mock responses.
    files: ["scripts/**", "tests/**"],
    rules: { "@typescript-eslint/no-explicit-any": "off", "max-lines": "off" },
  },
);
