import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import next from "ultracite/oxlint/next";
import react from "ultracite/oxlint/react";

export default defineConfig({
  extends: [core, react, next],
  options: { typeAware: true },
  rules: {
    // Our limits and exceptions, stricter or more precise than the preset's.
    complexity: ["error", { max: 20 }],
    eqeqeq: ["error", "always", { null: "ignore" }],
    "no-eq-null": "off",
    "typescript/no-require-imports": "error",
    "typescript/prefer-optional-chain": "error",
    // `() => setKey(null)` hides nothing; a returned void expression can.
    "typescript/no-confusing-void-expression": [
      "error",
      { ignoreArrowShorthand: true },
    ],
    // An async function that only returns a promise is what
    // promise-function-async asks for: the typed require-await allows it, the
    // base rule does not.
    "require-await": "off",
    "typescript/require-await": "error",
    // Objects only: `const [x] = typedArray` walks an iterator, in hot loops.
    "prefer-destructuring": ["error", { array: false, object: true }],

    // Reads every postMessage as window's: here they are channels' and workers'.
    "unicorn/require-post-message-target-origin": "off",

    // A TypeError is a network failure to fetch-retry.ts: a data fault is not.
    "unicorn/prefer-type-error": "off",
    // A worker's URL stays explicit for the bundler: new URL("./x.ts", …).
    "unicorn/relative-url-style": "off",

    // `then(ok, failed)` keeps a throw in `ok` out of `failed`: a handover
    // settled either way (`then(settle, settle)`) or a task's own reject.
    "promise/prefer-catch": "off",

    // Forbids the swap `[a[i], a[j]] = [a[j], a[i]]` and a restore of two
    // members from the pair that held them.
    "unicorn/no-unreadable-array-destructuring": "off",

    // Takes `typedArray.slice()` for an array: its fix makes a plain one.
    "unicorn/prefer-spread": "off",

    // They fight how this code is written: helpers below their callers,
    // comments beside the line they explain (the preset leaves key order
    // free since ultracite 8.2).
    "func-style": "off",
    "no-inline-comments": "off",
    "no-use-before-define": "off",

    // The work needs what they forbid: packed words and hash seeds, one
    // compile at a time, no array copies on a phone (ADR 0047), promises
    // around timers and workers, assertions on three's and TSL's types.
    "no-await-in-loop": "off",
    "no-bitwise": "off",
    "promise/avoid-new": "off",
    "typescript/no-unsafe-type-assertion": "off",
    "typescript/no-unsafe-class-instance-assignment": "off",
    "typescript/strict-boolean-expressions": "off",
    "unicorn/no-array-reverse": "off",
    "unicorn/no-array-sort": "off",
  },
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "next-env.d.ts",
    ".agents/**",
    ".claude/skills/**",
    "public/**",
    "data/**",
    "aesthetic-sandbox.html",
  ],
  overrides: [
    {
      // "use cache" functions and Next's config hooks must be async.
      files: ["app/wissen/**/page.tsx", "next.config.ts"],
      rules: { "typescript/require-await": "off" },
    },
    {
      // These read a number off text with more behind it ("123px", "12 m", a
      // field padded with NUL), which Number() would make NaN.
      files: [
        "app/_components/inquiry-card.tsx",
        "lib/city/dxf.ts",
        "lib/city/plan-records.ts",
        "lib/city/shapefile.ts",
      ],
      rules: { "unicorn/prefer-number-coercion": "off" },
    },
    {
      // Overriding a method of ShadowNode's, which its types leave out, takes
      // a method signature in the cast: a property's would not allow it.
      files: ["app/_components/sun-rig.ts"],
      rules: { "typescript/method-signature-style": "off" },
    },
    {
      // watchGone's listener is one per walk on purpose: three adds one
      // function once per geometry, and the first walk's stop would take it.
      files: ["app/_components/post-stack.ts"],
      rules: { "unicorn/consistent-function-scoping": "off" },
    },
    {
      files: ["lib/city/terrain-geometry.ts"],
      rules: { "oxc/erasing-op": "off" },
    },
    {
      // The scene runs in a worker where it can (ADR 0061), which has no
      // document, window or page address: scene code reads the page
      // through page-view.ts. The .tsx are the page's.
      files: ["app/_components/*.ts", "lib/**/*.ts"],
      rules: {
        "no-restricted-globals": [
          "error",
          {
            name: "document",
            message:
              "the scene runs in a worker (ADR 0061): read the page through page-view.ts",
          },
          {
            name: "window",
            message:
              "the scene runs in a worker (ADR 0061): read the page through page-view.ts",
          },
          {
            name: "location",
            message:
              "the scene runs in a worker (ADR 0061): read the page through page-view.ts",
          },
        ],
      },
    },
    {
      // The page's own modules: the scene's host, the crash trail, the
      // input and export, the agent bridge; page-view.ts is the one door to the document,
      // and the page halves of nameplate-glyphs.ts (the letters),
      // scene-profile.ts (the budget) and gpu-support.ts (the probe) run
      // only there.
      files: [
        "app/_components/agent-bridge.ts",
        "app/_components/ask-voice.ts",
        "app/_components/crash-reports.ts",
        "app/_components/crash-trail.ts",
        "app/_components/device-orientation.ts",
        "app/_components/gpu-safety.ts",
        "app/_components/gpu-support.ts",
        "app/_components/image-export.ts",
        "app/_components/nameplate-glyphs.ts",
        "app/_components/page-view.ts",
        "app/_components/page-visible.ts",
        "app/_components/poc-debug.ts",
        "app/_components/prompt-flight.ts",
        "app/_components/save-file.ts",
        "app/_components/scene-client.ts",
        "app/_components/scene-host.ts",
        "app/_components/scene-profile.ts",
        "app/_components/use-coarse-pointer.ts",
        "**/*.test.ts",
      ],
      rules: { "no-restricted-globals": "off" },
    },
    {
      files: ["**/*.{test,spec}.{ts,tsx}", "e2e/**"],
      rules: {
        complexity: "off",
        "typescript/no-explicit-any": "off",
        // A fake that resolves at once breaks one of three rules whichever way
        // it is written: promise-function-async without `async`,
        // no-useless-promise-resolve-reject with Promise.resolve, this without.
        "typescript/require-await": "off",
      },
    },
  ],
});
