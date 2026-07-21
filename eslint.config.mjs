import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Recorder renders user-selected blob/data URLs, canvas snapshots, QR codes,
    // and frame-accurate editor media. These cannot use Next's optimization
    // pipeline without changing URL lifetime, sizing, or capture semantics.
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "native/macos/.build/**",
    "public/draco/**",
    "public/ffmpeg/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
