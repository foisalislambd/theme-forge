#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs";
import { loadConfig } from "../core/config";
import { scanProject } from "../core/scanner";
import { Builder } from "../core/builder";
import type { UserConfig } from "../core/types";

interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command = "studio", ...rest] = argv;
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    }
  }
  return { command, flags };
}

function flagsToConfig(flags: Record<string, string | boolean>): UserConfig {
  const cfg: UserConfig = {};
  if (typeof flags.root === "string") cfg.root = flags.root;
  if (typeof flags.build === "string") cfg.buildCommand = flags.build;
  if (typeof flags.publicDir === "string") cfg.publicDir = flags.publicDir;
  return cfg;
}

function resolveProjectRoot(flags: Record<string, string | boolean>): string {
  const p = typeof flags.cwd === "string" ? flags.cwd : process.cwd();
  return path.resolve(p);
}

const HELP = `
Theme Forge — database-free content editor for any frontend.
Embed the editor in your app via "theme-forge/react" + "theme-forge/next".
This CLI provides helper commands for scanning and building.

Usage:
  theme-forge <command> [options]

Commands:
  scan          Scan the project and print a content summary.
  build         Run the project's build command with live output.
  init          Write a starter theme-forge.config.json.

Options:
  --cwd <dir>        Project root (default: current directory)
  --root <dir>       Source dir to scan (default: src)
  --build "<cmd>"    Build command (default: npm run build)
  --publicDir <dir>  Public/static dir for images (default: public)
  -h, --help         Show this help

Examples:
  theme-forge scan
  theme-forge build --build "npm run build"
  theme-forge init
`;

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("-h") || argv.includes("--help")) {
    console.log(HELP);
    return;
  }

  const { command, flags } = parseArgs(argv);
  if (!argv.length) {
    console.log(HELP);
    return;
  }
  const projectRoot = resolveProjectRoot(flags);
  const config = loadConfig(projectRoot, flagsToConfig(flags));

  switch (command) {
    case "init": {
      const target = path.join(projectRoot, "theme-forge.config.json");
      if (fs.existsSync(target) && !flags.force) {
        console.error(`✗ ${target} already exists (use --force to overwrite).`);
        process.exit(1);
      }
      const sample = {
        root: config.root,
        include: config.include,
        exclude: config.exclude,
        textAttributes: config.textAttributes,
        imageAttributes: config.imageAttributes,
        publicDir: config.publicDir,
        imageUploadDir: config.imageUploadDir,
        buildCommand: config.buildCommand,
        port: config.port,
      };
      fs.writeFileSync(target, JSON.stringify(sample, null, 2) + "\n");
      console.log(`✓ Wrote ${target}`);
      return;
    }

    case "scan": {
      const result = await scanProject(config);
      const texts = result.items.filter((i) => i.kind === "text").length;
      const images = result.items.filter((i) => i.kind === "image").length;
      console.log(`\nTheme Forge scan — ${config.absRoot}`);
      console.log(`  Files with content : ${result.files.length}`);
      console.log(`  Text items         : ${texts}`);
      console.log(`  Image items        : ${images}`);
      if (result.errors.length) {
        console.log(`  Parse errors       : ${result.errors.length}`);
        for (const e of result.errors.slice(0, 5))
          console.log(`    - ${e.file}: ${e.message}`);
      }
      console.log("");
      return;
    }

    case "build": {
      const builder = new Builder(config);
      await new Promise<void>((resolve) => {
        builder.on("event", (evt) => {
          if (evt.type === "log") process.stdout.write(evt.chunk);
          else if (evt.type === "start") console.log(`$ ${evt.command}\n`);
          else if (evt.type === "end") {
            console.log(`\n${evt.ok ? "✓" : "✗"} exit ${evt.code} in ${(evt.durationMs / 1000).toFixed(1)}s`);
            process.exitCode = evt.ok ? 0 : 1;
            resolve();
          } else if (evt.type === "error") {
            console.error(evt.message);
            process.exitCode = 1;
            resolve();
          }
        });
        builder.start();
      });
      return;
    }

    default: {
      console.error(`✗ Unknown command: ${command}\n`);
      console.log(HELP);
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error("✗", err.message);
  process.exit(1);
});
