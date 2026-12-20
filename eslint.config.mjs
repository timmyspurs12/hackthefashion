import { FlatCompat } from "@eslint/eslintrc";
import { globalIgnores } from "eslint/config";

// Next.js 15's eslint-config-next presets are legacy shareable configs.
// FlatCompat translates them for ESLint 9's flat-config loader.
const compat = new FlatCompat({
  baseDirectory: import.meta.dirname,
});

const eslintConfig = [
  ...compat.config({
    extends: ["next/core-web-vitals", "next/typescript"],
  }),
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
];

export default eslintConfig;
