import fs from "node:fs";
import path from "node:path";
import fg from "fast-glob";
import { parse } from "@babel/parser";
import _traverse from "@babel/traverse";
import type { ResolvedConfig, ContentItem, ScanResult } from "./types";

// @babel/traverse ships as CJS with a `.default` under ESM interop.
const traverse = (_traverse as unknown as { default?: typeof _traverse })
  .default ?? _traverse;

const IMAGE_EXT =
  /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)(\?.*)?$/i;

export function isColor(value: string): boolean {
  const s = value.trim();
  if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) return true;
  if (/^(rgb|rgba|hsl|hsla)\([^)]*\)$/i.test(s)) return true;
  return false;
}

/** Object-property keys whose string values are not user-visible copy. */
const NON_TEXT_KEYS = new Set([
  "href", "src", "srcset", "poster", "classname", "class", "id", "key",
  "type", "rel", "target", "htmlfor", "as", "to", "link", "url", "path",
  "slug", "sizes", "referrerpolicy", "loading", "method", "action", "style",
  "icon", "fill", "stroke", "variant", "datatestid", "name_", "tag", "tagname",
  "component", "format", "lang", "locale", "dir", "charset", "viewport",
  "variable", "buildcommand", "imageuploaddir", "publicdir", "previewcommand",
  "basepath", "command", "root", "port", "env", "font", "fontfamily",
]);

/**
 * Heuristic: does this raw string look like human-visible UI copy (rather than
 * a class name, path, url, identifier, slug, or code token)?
 */
export function looksLikeText(raw: string): boolean {
  const t = raw.trim();
  if (t.length < 2) return false;
  if (!/[A-Za-z]/.test(t)) return false;
  if (/^https?:\/\//i.test(t)) return false; // url
  if (/^[-./#@]/.test(t)) return false; // path / route / selector / handle / css-var
  if (/\//.test(t) && !/\s/.test(t)) return false; // file/module path without spaces
  if (/^[a-z0-9]+([-_:][a-z0-9]+)+$/i.test(t)) return false; // kebab/snake/ns token
  if (/\b(px|rem|em|vh|vw|fr)\b/.test(t) && !/\s\S+\s/.test(t)) return false; // css unit
  // single lowercase word with no space => likely an enum/key/className token
  if (!/\s/.test(t) && /^[a-z][a-z0-9]*$/.test(t) && t.length <= 16) return false;
  return true;
}

export function isImageSource(value: string): boolean {
  if (!value) return false;
  if (IMAGE_EXT.test(value)) return true;
  if (/^\/(images?|img|assets|uploads|media)\//i.test(value)) return true;
  if (/^https?:\/\/\S+\.(png|jpe?g|webp|gif|svg|avif)/i.test(value)) return true;
  if (/^data:image\//i.test(value)) return true;
  return false;
}

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

function parseCode(code: string) {
  return parse(code, {
    sourceType: "module",
    errorRecovery: true,
    plugins: [
      "jsx",
      "typescript",
      "decorators-legacy",
      "classProperties",
      "topLevelAwait",
      "importAttributes",
    ],
  });
}

function lineAt(code: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < code.length; i++) {
    if (code.charCodeAt(i) === 10) line++;
  }
  return line;
}

function snippet(code: string, start: number, end: number): string {
  const from = Math.max(0, start - 30);
  const to = Math.min(code.length, end + 30);
  return code
    .slice(from, to)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/**
 * Extract every editable text/image item from a single source file.
 * IDs are assigned by accepted-node order, which is stable across re-scans
 * as long as the surrounding code structure is unchanged (value edits are fine).
 */
export function extractFromCode(
  code: string,
  relFile: string,
  config: ResolvedConfig
): ContentItem[] {
  const ast = parseCode(code);
  const items: ContentItem[] = [];
  const textAttrs = new Set(config.textAttributes);
  const imageAttrs = new Set(config.imageAttributes);
  let index = 0;

  const push = (
    kind: ContentItem["kind"],
    value: string,
    start: number,
    end: number,
    syntax: ContentItem["syntax"],
    attr?: string
  ) => {
    items.push({
      id: `${relFile}#${index++}`,
      kind,
      file: relFile,
      attr,
      value,
      syntax,
      start,
      end,
      line: lineAt(code, start),
      context: snippet(code, start, end),
    });
  };

  traverse(ast, {
    JSXText(p) {
      const raw = p.node.value;
      const trimmed = raw.trim();
      if (!trimmed) return;
      if (trimmed.length < config.minTextLength) return;
      if (config.skipNonAlphaText && !/[A-Za-z\u00C0-\uFFFF]/.test(trimmed)) {
        return;
      }
      if (p.node.start == null) return;
      const leading = raw.length - raw.trimStart().length;
      const start = p.node.start + leading;
      const end = start + trimmed.length;
      push("text", trimmed, start, end, "jsxText");
    },
    JSXAttribute(p) {
      const name = p.node.name;
      if (name.type !== "JSXIdentifier") return;
      const attr = name.name;
      const v = p.node.value;
      if (!v || v.type !== "StringLiteral") return;
      if (v.start == null || v.end == null) return;
      const value = v.value;
      const start = v.start + 1; // skip opening quote
      const end = v.end - 1; // skip closing quote

      let kind: ContentItem["kind"] | null = null;
      if (imageAttrs.has(attr) && isImageSource(value)) kind = "image";
      else if (isImageSource(value)) kind = "image";
      else if (isColor(value)) kind = "color";
      else if (textAttrs.has(attr) && value.trim().length >= config.minTextLength)
        kind = "text";

      if (!kind) return;
      push(kind, value, start, end, "jsxAttr", attr);
    },
    StringLiteral(p) {
      // Capture content that lives outside JSX text/attributes: object-literal
      // data (cards, feature lists), arrays, and `{"..."}` expressions.
      // JSX attribute strings are handled by the JSXAttribute visitor above.
      const parent = p.parent;
      if (parent.type === "JSXAttribute") return;
      if (parent.type === "ImportDeclaration") return;
      if (parent.type === "TSLiteralType" || parent.type === "ExportNamedDeclaration") return;
      if (parent.type === "TSEnumMember" || parent.type === "TSPropertySignature") return;
      // Skip strings used in comparisons/logic to avoid breaking behaviour.
      if (parent.type === "BinaryExpression") return;
      if (p.node.start == null || p.node.end == null) return;

      const value = p.node.value;
      const start = p.node.start + 1;
      const end = p.node.end - 1;

      // Determine the owning object-property key (if any).
      let key: string | undefined;
      let keyLower: string | undefined;
      if (parent.type === "ObjectProperty") {
        if (parent.key.type === "Identifier") key = parent.key.name;
        else if (parent.key.type === "StringLiteral") key = parent.key.value;
        keyLower = key?.toLowerCase();
      }

      // 1) Images anywhere (e.g. `image: "/images/x.webp"`).
      if (isImageSource(value)) {
        push("image", value, start, end, "js", key);
        return;
      }
      // 2) Colours (theme tokens, inline styles).
      if (isColor(value)) {
        push("color", value, start, end, "js", key);
        return;
      }

      // 3) Visible text inside data structures / expressions.
      if (keyLower && NON_TEXT_KEYS.has(keyLower)) return;
      const inDataPosition =
        parent.type === "ObjectProperty" ||
        parent.type === "ArrayExpression" ||
        parent.type === "JSXExpressionContainer" ||
        parent.type === "ConditionalExpression" ||
        parent.type === "LogicalExpression";
      if (!inDataPosition) return;
      if (value.trim().length < config.minTextLength) return;
      if (!looksLikeText(value)) return;
      push("text", value, start, end, "js", key);
    },
  });

  return items;
}

/** Scan all matching files under the configured root. */
export async function scanProject(
  config: ResolvedConfig
): Promise<ScanResult> {
  const entries = await fg(config.include, {
    cwd: config.absRoot,
    ignore: config.exclude,
    absolute: false,
    dot: false,
  });

  const items: ContentItem[] = [];
  const files: string[] = [];
  const errors: ScanResult["errors"] = [];

  for (const rel of entries.sort()) {
    const relFromProject = toPosix(
      path.relative(config.projectRoot, path.join(config.absRoot, rel))
    );
    const abs = path.join(config.absRoot, rel);
    let code: string;
    try {
      code = fs.readFileSync(abs, "utf8");
    } catch (err) {
      errors.push({ file: relFromProject, message: (err as Error).message });
      continue;
    }
    try {
      const fileItems = extractFromCode(code, relFromProject, config);
      if (fileItems.length) {
        files.push(relFromProject);
        items.push(...fileItems);
      }
    } catch (err) {
      errors.push({ file: relFromProject, message: (err as Error).message });
    }
  }

  return {
    items,
    files,
    errors,
    scannedAt: new Date().toISOString(),
  };
}
