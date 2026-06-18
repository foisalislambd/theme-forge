import fs from "node:fs";
import path from "node:path";
import { extractFromCode } from "./scanner";
import type {
  ResolvedConfig,
  EditRequest,
  SaveResult,
  ContentItem,
} from "./types";

/** Escape a value so it is safe to drop into JSX text (between tags). */
function escapeJsxText(value: string): string {
  return value
    .replace(/{/g, "&#123;")
    .replace(/}/g, "&#125;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Escape a value to live inside a JSX attribute string (HTML entities). */
function escapeJsxAttr(value: string, quote: string): string {
  if (quote === "'") return value.replace(/'/g, "&#39;");
  return value.replace(/"/g, "&quot;");
}

/** Escape a value to live inside a JS/TS string literal (backslash escapes). */
function escapeJsString(value: string, quote: string): string {
  let out = value
    .replace(/\\/g, "\\\\")
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t");
  if (quote === "'") out = out.replace(/'/g, "\\'");
  else if (quote === "`") out = out.replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  else out = out.replace(/"/g, '\\"');
  return out;
}

function projectRelToAbs(config: ResolvedConfig, relFile: string): string {
  return path.resolve(config.projectRoot, relFile);
}

/**
 * Apply a set of edits to the project source.
 *
 * Strategy: group edits by file, re-scan each file fresh from disk to obtain
 * current offsets keyed by stable id, then splice values in from the end of
 * the file to the start so earlier offsets stay valid.
 */
export function applyEdits(
  config: ResolvedConfig,
  edits: EditRequest[]
): SaveResult {
  const result: SaveResult = {
    changedFiles: [],
    appliedCount: 0,
    skipped: [],
  };

  // Group edits by file (id = "<relFile>#<index>").
  const byFile = new Map<string, EditRequest[]>();
  for (const edit of edits) {
    const hashIdx = edit.id.lastIndexOf("#");
    if (hashIdx === -1) {
      result.skipped.push({ id: edit.id, reason: "malformed id" });
      continue;
    }
    const file = edit.id.slice(0, hashIdx);
    const list = byFile.get(file) ?? [];
    list.push(edit);
    byFile.set(file, list);
  }

  for (const [relFile, fileEdits] of byFile) {
    const abs = projectRelToAbs(config, relFile);
    let code: string;
    try {
      code = fs.readFileSync(abs, "utf8");
    } catch {
      for (const e of fileEdits)
        result.skipped.push({ id: e.id, reason: "file not found" });
      continue;
    }

    let current: ContentItem[];
    try {
      current = extractFromCode(code, relFile, config);
    } catch (err) {
      for (const e of fileEdits)
        result.skipped.push({
          id: e.id,
          reason: `parse failed: ${(err as Error).message}`,
        });
      continue;
    }

    const byId = new Map(current.map((it) => [it.id, it]));

    // Build concrete replacements with up-to-date offsets.
    const replacements: { start: number; end: number; text: string }[] = [];
    for (const edit of fileEdits) {
      const item = byId.get(edit.id);
      if (!item) {
        result.skipped.push({ id: edit.id, reason: "id no longer present" });
        continue;
      }
      if (edit.value === item.value) continue; // no-op

      let text: string;
      if (item.syntax === "jsxText") {
        text = escapeJsxText(edit.value);
      } else {
        const quote = code[item.start - 1] ?? '"';
        text =
          item.syntax === "jsxAttr"
            ? escapeJsxAttr(edit.value, quote)
            : escapeJsString(edit.value, quote);
      }
      replacements.push({ start: item.start, end: item.end, text });
    }

    if (!replacements.length) continue;

    // Apply from end to start.
    replacements.sort((a, b) => b.start - a.start);
    let next = code;
    for (const r of replacements) {
      next = next.slice(0, r.start) + r.text + next.slice(r.end);
      result.appliedCount++;
    }

    if (next !== code) {
      fs.writeFileSync(abs, next, "utf8");
      result.changedFiles.push(relFile);
    }
  }

  return result;
}
