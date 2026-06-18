export type ContentKind = "text" | "image" | "color";

/** A single editable piece of content discovered in the source. */
export interface ContentItem {
  /** Stable identifier: `<relativeFile>#<index>`. */
  id: string;
  kind: ContentKind;
  /** Project-relative POSIX path of the source file. */
  file: string;
  /** JSX attribute name, when the item came from an attribute (e.g. "alt"). */
  attr?: string;
  /** Current value (visible text, or image src). */
  value: string;
  /**
   * Where the value lives, which determines how it is escaped on write:
   * - "jsxText": between JSX tags (escape `<>{}`)
   * - "jsxAttr": JSX attribute string (escape with HTML entities)
   * - "js": JS/TS string literal (escape with backslashes)
   */
  syntax: "jsxText" | "jsxAttr" | "js";
  /** Byte offset of the value start inside the file (exclusive of quotes). */
  start: number;
  /** Byte offset of the value end inside the file. */
  end: number;
  /** 1-based line where the value begins (for editor context). */
  line: number;
  /** A short surrounding snippet for editor context. */
  context: string;
}

/** A pending change requested by the editor. */
export interface EditRequest {
  id: string;
  value: string;
}

export interface ResolvedConfig {
  projectRoot: string;
  configPath: string | null;
  root: string;
  include: string[];
  exclude: string[];
  textAttributes: string[];
  imageAttributes: string[];
  publicDir: string;
  imageUploadDir: string;
  publicUrlBase: string;
  buildCommand: string;
  previewCommand: string;
  minTextLength: number;
  skipNonAlphaText: boolean;
  port: number;
  absRoot: string;
  absPublicDir: string;
  absUploadDir: string;
}

export type UserConfig = Partial<
  Omit<
    ResolvedConfig,
    "projectRoot" | "configPath" | "absRoot" | "absPublicDir" | "absUploadDir"
  >
>;

export interface ScanResult {
  items: ContentItem[];
  files: string[];
  scannedAt: string;
  errors: { file: string; message: string }[];
}

export interface SaveResult {
  changedFiles: string[];
  appliedCount: number;
  skipped: { id: string; reason: string }[];
}
