// ESLint root flat config — adopted by RFC 001 (docs/rfcs/001-eslint-adoption.md).
//
// Why this file exists: every workspace's `lint` script was `tsc --noEmit`
// (a duplicate of typecheck), so the scorecard's "Lint … 100% green" row
// enforced nothing. This config makes `npm run lint` a real gate.
//
// Phase 1 policy (RFC 001): correctness rules are errors; rules with a large
// legacy count start as warnings with a project plan card to tighten (phase 2);
// type-aware rules come in phase 3. Budgets only tighten (project §6.4).

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  // ---------------------------------------------------------------------------
  // Ignores: build output, generated native trees, deps, QA artifacts
  // ---------------------------------------------------------------------------
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "apps/web/.next/**",
      "apps/web/out/**",
      "apps/web/public/**",
      "apps/mobile/.expo/**",
      "apps/mobile/android/**",
      "apps/mobile/ios/**",
      "coverage/**",
      "qa-report/**",
      // Non-source file types never lint (flat config matches every file that
      // is not ignored; the TS parser would otherwise choke on wrangler.toml
      // and friends).
      "**/*.toml",
      "**/*.json",
      "**/*.jsonc",
      "**/*.md",
      "**/*.sql",
      "**/*.yml",
      "**/*.yaml",
      "**/*.html",
    ],
  },

  // ---------------------------------------------------------------------------
  // Base: recommended JS + TS (non-type-aware in phase 1, see RFC 001 §Rollout)
  // ---------------------------------------------------------------------------
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
    },
    rules: {
      // Correctness gate — errors block merge. Each rule below is in the RFC.
      // console: `warn`/`error` are the structured operational logging channel
      // (Workers + RN emit logs to the console API; every existing call site
      // uses a "[PREFIX] context" shape — audited during RFC 001 rollout).
      // `console.log` stays an error: that is the §9.6 debris class.
      "no-console": ["error", { allow: ["warn", "error"] }],
      "no-fallthrough": "error",
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-self-assign": "error",
      "no-constant-binary-expression": "error",
      "no-async-promise-executor": "error",
      "no-prototype-builtins": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Phase 1 (RFC 001): the 45 pre-existing `any`s stay visible as warnings
      // so the gate ships green; the scorecard's "zero NEW any" is enforced by
      // review on any PR whose diff ADDS one. Phase 2 tightens to error + a
      // --max-warnings ratchet as the count reaches zero (project plan card).
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-array-constructor": "error",
      "@typescript-eslint/no-dupe-class-members": "error",
      "@typescript-eslint/no-loss-of-precision": "error",
      "@typescript-eslint/no-this-alias": "error",
      "@typescript-eslint/no-unnecessary-type-constraint": "error",
    },
  },

  // ---------------------------------------------------------------------------
  // Scoped relaxations (each one deliberate, documented; see RFC 001 §2)
  // ---------------------------------------------------------------------------

  // Test files: console output is the test runner's interface; assertion
  // scaffolding legitimately holds partially-unused fixtures.
  {
    files: ["**/*.test.ts", "**/*.test.tsx"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },

  // CLI tooling under scripts/: stdout IS the interface (QA batteries, CI
  // guards, backup/restore tooling).
  {
    files: ["scripts/**"],
    rules: {
      "no-console": "off",
    },
  },

  // Build/deploy config files (next.config.ts, postcss.config.mjs,
  // wrangler config, eslint.config.mjs itself): tooling output by design.
  {
    files: [
      "*.config.*",
      "**/*.config.*",
      "apps/api/wrangler.*",
      ".github/**",
    ],
    rules: {
      "no-console": "off",
    },
  },

  // Expo config plugins and babel config are CommonJS by convention
  // (module.exports + require is the documented Expo idiom).
  {
    files: ["apps/mobile/babel.config.js", "apps/mobile/plugins/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        module: "readonly",
        require: "readonly",
        exports: "writable",
        __dirname: "readonly",
      },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },

  // Known deliberate console.log (project §5.1 minimal-touch rule — the file
  // is maintainer's area): rate-limit deny debug line, to be converted to
  // structured logging by the API owner; allowlisted here so the gate can
  // ship before that conversion. Remove this block when the log is converted.
  {
    files: ["apps/api/src/lib/rate-limit-do.ts"],
    rules: {
      "no-console": "off",
    },
  },

  // ---------------------------------------------------------------------------
  // React workspaces: hooks correctness (stale-closure bug class)
  // ---------------------------------------------------------------------------
  {
    files: ["apps/web/src/**/*.{ts,tsx}", "apps/mobile/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
);
