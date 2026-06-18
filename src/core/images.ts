import fs from "node:fs";
import path from "node:path";
import type { ResolvedConfig } from "./types";

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/avif": "avif",
  "image/x-icon": "ico",
  "image/bmp": "bmp",
};

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 40) || "image";
}

export interface UploadResult {
  /** Public URL to reference in source, e.g. "/uploads/hero-1234.webp". */
  url: string;
  /** Absolute path on disk where the file was written. */
  absPath: string;
}

/**
 * Decode a base64 data URL and save it into the configured upload directory.
 * Returns the public URL to put into the source `src` attribute.
 */
export function saveUpload(
  config: ResolvedConfig,
  fileName: string,
  dataUrl: string
): UploadResult {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Invalid data URL");
  const mime = match[1];
  const ext = EXT_BY_MIME[mime] || path.extname(fileName).replace(".", "") || "png";
  const buffer = Buffer.from(match[2], "base64");

  fs.mkdirSync(config.absUploadDir, { recursive: true });
  const unique = `${slug(fileName)}-${Date.now().toString(36)}.${ext}`;
  const absPath = path.join(config.absUploadDir, unique);
  fs.writeFileSync(absPath, buffer);

  // Derive public URL from the path relative to publicDir.
  const relToPublic = path
    .relative(config.absPublicDir, absPath)
    .split(path.sep)
    .join("/");
  const base = config.publicUrlBase.endsWith("/")
    ? config.publicUrlBase
    : config.publicUrlBase + "/";
  const url = (base + relToPublic).replace(/\/{2,}/g, "/");

  return { url, absPath };
}

const IMG_EXT = /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)$/i;

/** List every image under the public directory as site-relative URLs. */
export function listImages(config: ResolvedConfig, limit = 500): string[] {
  const base = config.absPublicDir;
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= limit) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        walk(full);
      } else if (IMG_EXT.test(e.name)) {
        const rel = path.relative(base, full).split(path.sep).join("/");
        const prefix = config.publicUrlBase.endsWith("/")
          ? config.publicUrlBase
          : config.publicUrlBase + "/";
        out.push((prefix + rel).replace(/\/{2,}/g, "/"));
      }
    }
  };
  walk(base);
  return out;
}

/** Resolve a public image URL to an absolute file path for preview serving. */
export function resolvePublicImage(
  config: ResolvedConfig,
  url: string
): string | null {
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return null;
  const clean = url.split("?")[0].replace(/^\//, "");
  const abs = path.resolve(config.absPublicDir, clean);
  if (!abs.startsWith(config.absPublicDir)) return null; // path traversal guard
  return fs.existsSync(abs) ? abs : null;
}
