import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The C++ engine (engine/src/*.cpp/.hpp) isn't JS/TS at all, and its
    // gitignored build/ output (CMake-generated files, some of which
    // carry a .ts extension despite being unrelated to TypeScript, e.g.
    // engine/build/CMakeFiles/*/compiler_depend.ts) isn't either —
    // `build/**` above only matches a top-level build/ directory, not
    // engine/build/**, so this needs its own entry.
    "engine/**",
  ]),
]);

export default eslintConfig;
