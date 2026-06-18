import fs from "node:fs";
import path from "node:path";
import type { ResolvedConfig, UserConfig } from "./types";

const CONFIG_NAMES = [
  "theme-forge.config.json",
  "theme-forge.config.js",
  ".theme-forge.json",
];

export const DEFAULT_CONFIG: Omit<
  ResolvedConfig,
  "projectRoot" | "configPath" | "absRoot" | "absPublicDir" | "absUploadDir"
> = {
  // Root of the source code to scan (relative to project root).
  root: "src",
  include: ["**/*.{js,jsx,ts,tsx}"],
  exclude: [
    "**/node_modules/**",
    "**/.next/**",
    "**/dist/**",
    "**/build/**",
    "**/*.d.ts",
    "**/*.test.*",
    "**/*.spec.*",
    "**/*.stories.*",
  ],
  // JSX attributes whose string values are treated as editable text.
  textAttributes: [
    "alt",
    "title",
    "placeholder",
    "label",
    "aria-label",
    "content",
    "value",
  ],
  // JSX attributes whose string values are treated as images.
  imageAttributes: ["src", "poster", "srcSet"],
  publicDir: "public",
  imageUploadDir: "public/uploads",
  publicUrlBase: "/",
  buildCommand: "npm run build",
  previewCommand: "npm run start",
  minTextLength: 1,
  skipNonAlphaText: true,
  port: 4500,
};

export function loadConfig(
  projectRoot: string,
  overrides: UserConfig = {}
): ResolvedConfig {
  let fileConfig: UserConfig = {};
  let configPath: string | null = null;

  for (const name of CONFIG_NAMES) {
    const candidate = path.join(projectRoot, name);
    if (fs.existsSync(candidate)) {
      configPath = candidate;
      try {
        if (name.endsWith(".js")) {
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          fileConfig = require(candidate);
        } else {
          fileConfig = JSON.parse(fs.readFileSync(candidate, "utf8"));
        }
      } catch (err) {
        throw new Error(
          `Failed to read config "${candidate}": ${(err as Error).message}`
        );
      }
      break;
    }
  }

  const merged = {
    ...DEFAULT_CONFIG,
    ...fileConfig,
    ...overrides,
  };

  const resolved: ResolvedConfig = {
    ...merged,
    projectRoot,
    configPath,
    absRoot: path.resolve(projectRoot, merged.root),
    absPublicDir: path.resolve(projectRoot, merged.publicDir),
    absUploadDir: path.resolve(projectRoot, merged.imageUploadDir),
  };

  return resolved;
}
