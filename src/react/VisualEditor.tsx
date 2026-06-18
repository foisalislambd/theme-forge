"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ContentItem } from "../core/types";

export interface VisualEditorProps {
  items: ContentItem[];
  getValue: (item: ContentItem) => string;
  setEdit: (item: ContentItem, value: string) => void;
  /** Uploads a file and returns the new public URL (or null on failure). */
  uploadImage: (item: ContentItem, file: File) => Promise<string | null>;
  imageLibrary: string[];
  previewUrl: string;
  onPreviewUrlChange: (url: string) => void;
  /** Bumping this value forces the preview iframe to reload. */
  reloadToken: number;
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const IFRAME_CSS = `
  .tf-ed { outline: 1.5px dashed transparent; outline-offset: 2px; transition: outline-color .12s, background-color .12s; border-radius: 3px; }
  .tf-ed-text { cursor: text; }
  .tf-ed-text:hover { outline-color: #10b981; background: rgba(16,185,129,0.10); }
  .tf-ed-img { cursor: pointer; }
  .tf-ed-img:hover { outline: 2px solid #6366f1; outline-offset: 2px; }
  .tf-ed-dirty { outline: 1.5px solid #f59e0b !important; }
  [contenteditable="true"].tf-ed { outline: 2px solid #10b981 !important; background: rgba(16,185,129,0.14); cursor: text; }
  .tf-drop-active { outline: 3px dashed #6366f1 !important; background: rgba(99,102,241,0.12); }
`;

function basename(p: string): string {
  return p.split("/").pop() ?? p;
}

/** Resolve an <img> src to its logical project path (handles next/image). */
function logicalSrc(src: string): string {
  if (!src) return "";
  if (src.includes("/_next/image")) {
    const q = src.split("?")[1] ?? "";
    const u = new URLSearchParams(q).get("url");
    if (u) {
      try {
        return decodeURIComponent(u);
      } catch {
        return u;
      }
    }
  }
  try {
    return new URL(src, "http://x").pathname;
  } catch {
    return src.split("?")[0];
  }
}

function imgMatches(logical: string, value: string): boolean {
  if (!logical || !value) return false;
  if (/^https?:\/\//i.test(value)) return logical === value || value.includes(logical);
  const l = logical.split("?")[0];
  const v = value.split("?")[0];
  return l === v || l.endsWith(v) || v.endsWith(l) || basename(l) === basename(v);
}

export function VisualEditor({
  items,
  getValue,
  setEdit,
  uploadImage,
  imageLibrary,
  previewUrl,
  onPreviewUrlChange,
  reloadToken,
}: VisualEditorProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const frameLoadedRef = useRef(false);
  const [selected, setSelected] = useState<ContentItem | null>(null);
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [urlDraft, setUrlDraft] = useState(previewUrl);
  const [matchInfo, setMatchInfo] = useState<{ text: number; image: number } | null>(null);
  const [showColors, setShowColors] = useState(false);
  const [showLib, setShowLib] = useState(false);

  const colorItems = items.filter((i) => i.kind === "color");

  // Keep latest getValue without forcing re-annotation.
  const getValueRef = useRef(getValue);
  getValueRef.current = getValue;
  const setEditRef = useRef(setEdit);
  setEditRef.current = setEdit;
  const uploadRef = useRef(uploadImage);
  uploadRef.current = uploadImage;

  const findEl = useCallback((id: string): HTMLElement | null => {
    const doc = iframeRef.current?.contentDocument;
    return doc ? (doc.querySelector(`[data-tf-id="${CSS.escape(id)}"]`) as HTMLElement | null) : null;
  }, []);

  const annotate = useCallback(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc || !doc.body) return;

    if (!doc.getElementById("tf-ed-style")) {
      const style = doc.createElement("style");
      style.id = "tf-ed-style";
      style.textContent = IFRAME_CSS;
      doc.head.appendChild(style);
    }

    // ---- Text nodes ----
    // Include all text items (JSX text AND data-driven object/array strings).
    // Attribute-only text such as alt="" simply won't find a matching DOM
    // text node, so it is harmless to include here.
    const queue = new Map<string, ContentItem[]>();
    for (const it of items) {
      if (it.kind !== "text") continue;
      const arr = queue.get(it.value) ?? [];
      arr.push(it);
      queue.set(it.value, arr);
    }

    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    const wraps: { node: Text; item: ContentItem }[] = [];
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node as Text;
      const parent = text.parentElement;
      if (!parent) continue;
      if (parent.closest("[data-tf-id]")) continue;
      if (["SCRIPT", "STYLE", "NOSCRIPT"].includes(parent.tagName)) continue;
      const val = (text.nodeValue ?? "").trim();
      if (!val) continue;
      const arr = queue.get(val);
      if (arr && arr.length) wraps.push({ node: text, item: arr.shift()! });
    }

    let textCount = 0;
    for (const { node: textNode, item } of wraps) {
      if (!textNode.parentNode) continue;
      const span = doc.createElement("span");
      span.setAttribute("data-tf-id", item.id);
      span.className = "tf-ed tf-ed-text";
      span.textContent = getValueRef.current(item);
      textNode.parentNode.replaceChild(span, textNode);
      span.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        beginTextEdit(span, item);
      });
      textCount++;
    }

    // ---- Images ----
    const imgItems = items.filter((i) => i.kind === "image");
    const used = new Set<string>();
    let imgCount = 0;
    for (const img of Array.from(doc.querySelectorAll("img")) as HTMLImageElement[]) {
      if (img.dataset.tfId) continue;
      const logical = logicalSrc(img.getAttribute("src") ?? "");
      const item = imgItems.find((it) => !used.has(it.id) && imgMatches(logical, it.value));
      if (!item) continue;
      used.add(item.id);
      img.dataset.tfId = item.id;
      img.classList.add("tf-ed", "tf-ed-img");
      const cur = getValueRef.current(item);
      if (cur !== item.value) img.src = cur;
      img.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        setSelected(item);
      });
      img.addEventListener("dragover", (e) => {
        e.preventDefault();
        img.classList.add("tf-drop-active");
      });
      img.addEventListener("dragleave", () => img.classList.remove("tf-drop-active"));
      img.addEventListener("drop", async (e) => {
        e.preventDefault();
        img.classList.remove("tf-drop-active");
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        const url = await uploadRef.current(item, file);
        if (url) {
          img.src = url;
          img.classList.add("tf-ed-dirty");
        }
      });
      imgCount++;
    }

    setMatchInfo({ text: textCount, image: imgCount });
  }, [items, findEl]);

  function beginTextEdit(span: HTMLElement, item: ContentItem) {
    setSelected(item);
    span.contentEditable = "true";
    span.focus();
    const onBlur = () => {
      span.contentEditable = "false";
      const next = span.textContent ?? "";
      setEditRef.current(item, next);
      span.classList.toggle("tf-ed-dirty", next !== item.value);
      span.removeEventListener("blur", onBlur);
      span.removeEventListener("keydown", onKey);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        span.blur();
      }
      if (e.key === "Escape") {
        span.textContent = getValueRef.current(item);
        span.blur();
      }
    };
    span.addEventListener("blur", onBlur);
    span.addEventListener("keydown", onKey);
  }

  // Re-annotate whenever the iframe finishes loading.
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    frameLoadedRef.current = false;
    const onLoad = () => {
      setSelected(null);
      frameLoadedRef.current = true;
      // Wait a tick for client hydration to settle.
      setTimeout(annotate, 300);
    };
    iframe.addEventListener("load", onLoad);
    return () => iframe.removeEventListener("load", onLoad);
  }, [annotate, reloadToken]);

  // Items may finish loading after the iframe has already loaded; re-annotate
  // so freshly scanned text/images become editable without a manual re-scan.
  useEffect(() => {
    if (frameLoadedRef.current) annotate();
  }, [items, annotate]);

  useEffect(() => setUrlDraft(previewUrl), [previewUrl]);

  const widths: Record<typeof device, string> = {
    desktop: "100%",
    tablet: "820px",
    mobile: "390px",
  };

  // ---- Selected image controls ----
  const updateImageValue = (item: ContentItem, url: string) => {
    setEditRef.current(item, url);
    const el = findEl(item.id) as HTMLImageElement | null;
    if (el) {
      el.src = url;
      el.classList.toggle("tf-ed-dirty", url !== item.value);
    }
  };

  return (
    <div className="tf-visual">
      <div className="tf-visual-bar">
        <form
          className="tf-url-form"
          onSubmit={(e) => {
            e.preventDefault();
            onPreviewUrlChange(urlDraft || "/");
          }}
        >
          <span className="tf-url-prefix">preview</span>
          <input
            className="tf-input tf-url-input"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="/"
          />
        </form>
        <div className="tf-devices">
          {(["desktop", "tablet", "mobile"] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`tf-chip ${device === d ? "active" : ""}`}
              onClick={() => setDevice(d)}
            >
              {d}
            </button>
          ))}
        </div>
        {matchInfo && (
          <span className="tf-meta">
            {matchInfo.text} text · {matchInfo.image} images editable
          </span>
        )}
        {colorItems.length > 0 && (
          <button
            type="button"
            className={`tf-btn sm ${showColors ? "primary" : ""}`}
            onClick={() => setShowColors((s) => !s)}
          >
            🎨 Colors ({colorItems.length})
          </button>
        )}
        <button type="button" className="tf-btn sm" onClick={annotate}>
          Re-scan preview
        </button>
      </div>

      <div className="tf-visual-stage">
        <div className="tf-frame-wrap" style={{ maxWidth: widths[device] }}>
          <iframe
            ref={iframeRef}
            key={reloadToken}
            src={previewUrl}
            className="tf-frame"
            title="Live preview"
          />
        </div>

        {showColors && colorItems.length > 0 && (
          <div className="tf-prop tf-colors-panel">
            <div className="tf-prop-head">
              <span className="tf-tag color">theme colors</span>
              <button type="button" className="tf-x" onClick={() => setShowColors(false)}>
                ×
              </button>
            </div>
            <div className="tf-colors-list">
              {colorItems.map((c) => {
                const v = getValue(c);
                return (
                  <div key={c.id} className="tf-color-row">
                    <input
                      type="color"
                      className="tf-color-swatch"
                      value={HEX_RE.test(v) ? v : "#000000"}
                      onChange={(e) => setEditRef.current(c, e.target.value)}
                    />
                    <div className="tf-color-meta">
                      <input
                        className="tf-input"
                        value={v}
                        onChange={(e) => setEditRef.current(c, e.target.value)}
                      />
                      <span className="tf-meta">{c.attr ?? basename(c.file)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="tf-hint">Color changes apply after Save &amp; Rebuild.</p>
          </div>
        )}

        {selected?.kind === "image" && (
          <div className="tf-prop">
            <div className="tf-prop-head">
              <span className="tf-tag image">image</span>
              <button type="button" className="tf-x" onClick={() => setSelected(null)}>
                ×
              </button>
            </div>
            <p className="tf-meta">{selected.file}</p>
            <img className="tf-prop-thumb" src={getValue(selected)} alt="" />
            <input
              className="tf-input"
              value={getValue(selected)}
              onChange={(e) => updateImageValue(selected, e.target.value)}
              placeholder="/images/photo.webp or https://…"
            />
            <div className="row" style={{ display: "flex", gap: 8 }}>
              <label className="tf-upload">
                ⬆ Upload
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const url = await uploadRef.current(selected, f);
                    if (url) updateImageValue(selected, url);
                  }}
                />
              </label>
              {imageLibrary.length > 0 && (
                <button type="button" className="tf-upload" onClick={() => setShowLib((s) => !s)}>
                  🖼 Library
                </button>
              )}
            </div>
            {showLib && (
              <div className="tf-library">
                {imageLibrary.map((url) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={url}
                    src={url}
                    alt=""
                    title={url}
                    onClick={() => {
                      updateImageValue(selected, url);
                      setShowLib(false);
                    }}
                  />
                ))}
              </div>
            )}
            <p className="tf-hint">Tip: you can also drag an image file straight onto the picture.</p>
          </div>
        )}

        {selected?.kind === "text" && (
          <div className="tf-prop">
            <div className="tf-prop-head">
              <span className="tf-tag text">text</span>
              <button type="button" className="tf-x" onClick={() => setSelected(null)}>
                ×
              </button>
            </div>
            <p className="tf-meta">
              {selected.file} · line {selected.line}
            </p>
            <textarea
              className="tf-textarea"
              rows={4}
              value={getValue(selected)}
              onChange={(e) => {
                setEditRef.current(selected, e.target.value);
                const el = findEl(selected.id);
                if (el) {
                  el.textContent = e.target.value;
                  el.classList.toggle("tf-ed-dirty", e.target.value !== selected.value);
                }
              }}
            />
            <p className="tf-hint">Or click the text directly in the preview to edit it inline.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default VisualEditor;
