"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ContentItem, ScanResult, SaveResult } from "../core/types";
import { PANEL_CSS } from "./styles";
import { VisualEditor } from "./VisualEditor";

type Filter = "all" | "text" | "image" | "color" | "dirty";
type View = "visual" | "list";

export interface ThemeForgePanelProps {
  /** Base path where the Theme Forge API handlers are mounted. */
  basePath?: string;
  /** Optional className for the outer wrapper. */
  className?: string;
  /** Hide the built-in heading (when embedding under your own page header). */
  hideHeader?: boolean;
  /** Default view: "visual" (live preview) or "list". */
  defaultView?: View;
  /** Initial preview path for the visual editor (default "/"). */
  initialPreviewUrl?: string;
}

interface BuildLogLine {
  text: string;
  kind: "" | "err" | "ok";
}

export function ThemeForgePanel({
  basePath = "/api/theme-forge",
  className,
  hideHeader,
  defaultView = "visual",
  initialPreviewUrl = "/",
}: ThemeForgePanelProps) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [edits, setEdits] = useState<Map<string, string>>(new Map());
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>(defaultView);
  const [previewPath, setPreviewPath] = useState(initialPreviewUrl);
  const [reloadToken, setReloadToken] = useState(0);
  const [imageLibrary, setImageLibrary] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [building, setBuilding] = useState(false);
  const [buildLog, setBuildLog] = useState<BuildLogLine[]>([]);
  const [buildStatus, setBuildStatus] = useState<"idle" | "running" | "ok" | "fail">("idle");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "" | "ok" | "err" } | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const logEndRef = useRef<HTMLPreElement | null>(null);

  const api = useCallback((p: string) => `${basePath.replace(/\/$/, "")}/${p}`, [basePath]);

  const showToast = useCallback((msg: string, kind: "" | "ok" | "err" = "") => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const historyRef = useRef<{ past: Map<string, string>[]; future: Map<string, string>[] }>({
    past: [],
    future: [],
  });
  const [, setHistVersion] = useState(0);

  const loadImages = useCallback(async () => {
    try {
      const res = await fetch(api("images"));
      const data = await res.json();
      setImageLibrary(data.images ?? []);
    } catch {
      /* ignore */
    }
  }, [api]);

  const loadContent = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(api("content"));
      const data: ScanResult = await res.json();
      setItems(data.items ?? []);
      setEdits(new Map());
      historyRef.current = { past: [], future: [] };
      setHistVersion((v) => v + 1);
    } catch (err) {
      showToast("Failed to load content: " + (err as Error).message, "err");
    } finally {
      setLoading(false);
    }
  }, [api, showToast]);

  useEffect(() => {
    void loadContent();
    void loadImages();
  }, [loadContent, loadImages]);

  useEffect(() => {
    return () => esRef.current?.close();
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollTo(0, logEndRef.current.scrollHeight);
  }, [buildLog]);

  const dirtyCount = edits.size;

  const setEdit = useCallback((item: ContentItem, value: string) => {
    setEdits((prev) => {
      const next = new Map(prev);
      if (value === item.value) next.delete(item.id);
      else next.set(item.id, value);
      if (next.get(item.id) === prev.get(item.id) && next.size === prev.size) return prev;
      historyRef.current.past.push(new Map(prev));
      if (historyRef.current.past.length > 200) historyRef.current.past.shift();
      historyRef.current.future = [];
      return next;
    });
    setHistVersion((v) => v + 1);
  }, []);

  const revertItem = useCallback((id: string) => {
    setEdits((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      historyRef.current.past.push(new Map(prev));
      historyRef.current.future = [];
      return next;
    });
    setHistVersion((v) => v + 1);
    setReloadToken((t) => t + 1);
  }, []);

  const undo = useCallback(() => {
    setEdits((prev) => {
      const h = historyRef.current;
      if (!h.past.length) return prev;
      h.future.push(new Map(prev));
      return h.past.pop()!;
    });
    setHistVersion((v) => v + 1);
    setReloadToken((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    setEdits((prev) => {
      const h = historyRef.current;
      if (!h.future.length) return prev;
      h.past.push(new Map(prev));
      return h.future.pop()!;
    });
    setHistVersion((v) => v + 1);
    setReloadToken((t) => t + 1);
  }, []);

  const valueOf = useCallback(
    (item: ContentItem) => (edits.has(item.id) ? edits.get(item.id)! : item.value),
    [edits]
  );

  const visible = useMemo(() => {
    const q = search.toLowerCase();
    return items.filter((it) => {
      if (filter === "text" && it.kind !== "text") return false;
      if (filter === "image" && it.kind !== "image") return false;
      if (filter === "color" && it.kind !== "color") return false;
      if (filter === "dirty" && !edits.has(it.id)) return false;
      if (q) return it.value.toLowerCase().includes(q) || it.file.toLowerCase().includes(q);
      return true;
    });
  }, [items, filter, search, edits]);

  const groups = useMemo(() => {
    const map = new Map<string, ContentItem[]>();
    for (const it of visible) {
      const list = map.get(it.file) ?? [];
      list.push(it);
      map.set(it.file, list);
    }
    return [...map.entries()];
  }, [visible]);

  const save = useCallback(async (): Promise<SaveResult | null> => {
    if (!edits.size) return null;
    const payload = [...edits.entries()].map(([id, value]) => ({ id, value }));
    const res = await fetch(api("save"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ edits: payload }),
    });
    const out: SaveResult & { error?: string } = await res.json();
    if (out.error) throw new Error(out.error);
    return out;
  }, [api, edits]);

  const onSave = useCallback(async () => {
    setSaving(true);
    try {
      const out = await save();
      if (out) {
        showToast(`Saved ${out.appliedCount} change(s) in ${out.changedFiles.length} file(s)`, "ok");
        await loadContent();
        setReloadToken((t) => t + 1);
      }
    } catch (err) {
      showToast("Save failed: " + (err as Error).message, "err");
    } finally {
      setSaving(false);
    }
  }, [save, showToast, loadContent]);

  const ensureStream = useCallback(() => {
    if (esRef.current) return;
    const es = new EventSource(api("build/stream"));
    es.onmessage = (e) => {
      const evt = JSON.parse(e.data);
      if (evt.type === "start") {
        setBuildStatus("running");
        setBuildLog((l) => [...l, { text: `$ ${evt.command}\n`, kind: "ok" }]);
      } else if (evt.type === "log") {
        setBuildLog((l) => [...l, { text: evt.chunk, kind: evt.stream === "stderr" ? "err" : "" }]);
      } else if (evt.type === "end") {
        setBuildStatus(evt.ok ? "ok" : "fail");
        setBuilding(false);
        setBuildLog((l) => [
          ...l,
          { text: `\n${evt.ok ? "✓ Build complete" : "✗ Build failed"} (exit ${evt.code})\n`, kind: evt.ok ? "ok" : "err" },
        ]);
        showToast(evt.ok ? "Build succeeded" : "Build failed", evt.ok ? "ok" : "err");
      } else if (evt.type === "error") {
        setBuildStatus("fail");
        setBuilding(false);
        setBuildLog((l) => [...l, { text: "\n" + evt.message + "\n", kind: "err" }]);
      }
    };
    esRef.current = es;
  }, [api, showToast]);

  const onBuild = useCallback(async () => {
    try {
      if (edits.size) {
        setSaving(true);
        const out = await save();
        setSaving(false);
        if (out) {
          showToast(`Saved ${out.appliedCount} change(s)`, "ok");
          await loadContent();
        }
      }
      setConsoleOpen(true);
      setBuildLog([]);
      setBuilding(true);
      ensureStream();
      const res = await fetch(api("build"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const out = await res.json();
      if (out.error) throw new Error(out.error);
    } catch (err) {
      setBuilding(false);
      showToast("Build failed to start: " + (err as Error).message, "err");
    }
  }, [api, edits, save, ensureStream, loadContent, showToast]);

  const uploadImage = useCallback(
    async (item: ContentItem, file: File): Promise<string | null> => {
      const dataUrl: string = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(file);
      });
      try {
        const res = await fetch(api("upload"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: file.name, dataUrl }),
        });
        const out = await res.json();
        if (out.error) throw new Error(out.error);
        setEdit(item, out.url);
        showToast("Image uploaded", "ok");
        return out.url as string;
      } catch (err) {
        showToast("Upload failed: " + (err as Error).message, "err");
        return null;
      }
    },
    [api, setEdit, showToast]
  );

  const previewUrl = useCallback(
    (val: string) => {
      if (!val) return "";
      if (val.startsWith("data:")) return val;
      return api("image") + "?path=" + encodeURIComponent(val);
    },
    [api]
  );

  // Keyboard shortcuts: Ctrl/Cmd+S save, +Z undo, +Shift+Z / +Y redo, +Shift+B build.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      const inField =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      const key = e.key.toLowerCase();
      if (key === "s") {
        e.preventDefault();
        void onSave();
      } else if (key === "b" && e.shiftKey) {
        e.preventDefault();
        void onBuild();
      } else if (key === "z" && !inField) {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (key === "y" && !inField) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSave, onBuild, undo, redo]);

  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;

  return (
    <div className={`tf-root ${className ?? ""}`}>
      <style>{PANEL_CSS}</style>

      {!hideHeader && (
        <div className="tf-header">
          <div>
            <h2>🔨 Theme Customizer</h2>
            <p>Edit every text and image on your site, then rebuild — no database.</p>
          </div>
        </div>
      )}

      <div className="tf-toolbar">
        <div className="tf-viewtoggle">
          {(["visual", "list"] as View[]).map((v) => (
            <button
              key={v}
              type="button"
              className={`tf-chip ${view === v ? "active" : ""}`}
              onClick={() => setView(v)}
            >
              {v === "visual" ? "🖱 Visual" : "☰ List"}
            </button>
          ))}
        </div>
        {view === "list" && (
          <>
            <input
              className="tf-search"
              placeholder="Search text or files…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="tf-filters">
              {(["all", "text", "image", "color", "dirty"] as Filter[]).map((f) => (
                <button
                  key={f}
                  className={`tf-chip ${filter === f ? "active" : ""}`}
                  onClick={() => setFilter(f)}
                  type="button"
                >
                  {f === "dirty" ? "Changed" : f[0].toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="tf-actions">
          {dirtyCount > 0 && <span className="tf-badge">{dirtyCount} unsaved</span>}
          <button
            className="tf-btn sm"
            onClick={undo}
            disabled={!canUndo}
            type="button"
            title="Undo (Ctrl+Z)"
          >
            ↶
          </button>
          <button
            className="tf-btn sm"
            onClick={redo}
            disabled={!canRedo}
            type="button"
            title="Redo (Ctrl+Shift+Z)"
          >
            ↷
          </button>
          <button className="tf-btn" onClick={() => void loadContent()} type="button">
            Rescan
          </button>
          <button className="tf-btn" onClick={() => void onSave()} disabled={!dirtyCount || saving} type="button">
            {saving ? "Saving…" : "Save changes"}
          </button>
          <button className="tf-btn primary" onClick={() => void onBuild()} disabled={building} type="button">
            {building ? "Building…" : "Save & Rebuild"}
          </button>
        </div>
      </div>

      {view === "visual" ? (
        <VisualEditor
          items={items}
          getValue={valueOf}
          setEdit={setEdit}
          uploadImage={uploadImage}
          imageLibrary={imageLibrary}
          previewUrl={previewPath}
          onPreviewUrlChange={(u) => {
            setPreviewPath(u);
            setReloadToken((t) => t + 1);
          }}
          reloadToken={reloadToken}
        />
      ) : loading ? (
        <div className="tf-empty">
          <div className="tf-spinner" />
          <p>Scanning your project…</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="tf-empty">No matching content.</div>
      ) : (
        <div className="tf-list">
          {groups.map(([file, list]) => (
            <section key={file} className="tf-group">
              <h3>{file}</h3>
              <p className="tf-sub">{list.length} item(s)</p>
              {list.map((it) => (
                <ItemRow
                  key={it.id}
                  item={it}
                  value={valueOf(it)}
                  dirty={edits.has(it.id)}
                  onChange={(v) => setEdit(it, v)}
                  onUpload={(file) => void uploadImage(it, file)}
                  onRevert={() => revertItem(it.id)}
                  previewUrl={previewUrl}
                  imageLibrary={imageLibrary}
                />
              ))}
            </section>
          ))}
        </div>
      )}

      {consoleOpen && (
        <div className="tf-console">
          <div className="tf-console-head">
            <span className={`tf-dot ${buildStatus}`} />
            <strong>Build output</strong>
            <div className="tf-console-actions">
              <button
                className="tf-btn sm"
                type="button"
                onClick={() => void fetch(api("build/stop"), { method: "POST" })}
              >
                Stop
              </button>
              <button className="tf-btn sm" type="button" onClick={() => setConsoleOpen(false)}>
                Close
              </button>
            </div>
          </div>
          <pre className="tf-console-log" ref={logEndRef}>
            {buildLog.map((line, i) => (
              <span key={i} className={line.kind}>
                {line.text}
              </span>
            ))}
          </pre>
        </div>
      )}

      {toast && <div className={`tf-toast ${toast.kind}`}>{toast.msg}</div>}
    </div>
  );
}

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function ItemRow({
  item,
  value,
  dirty,
  onChange,
  onUpload,
  onRevert,
  previewUrl,
  imageLibrary,
}: {
  item: ContentItem;
  value: string;
  dirty: boolean;
  onChange: (v: string) => void;
  onUpload: (file: File) => void;
  onRevert: () => void;
  previewUrl: (v: string) => string;
  imageLibrary: string[];
}) {
  const [imgError, setImgError] = useState(false);
  const [showLib, setShowLib] = useState(false);
  return (
    <div className={`tf-item ${dirty ? "dirty" : ""}`}>
      <div className="tf-item-head">
        <span className={`tf-tag ${item.kind}`}>{item.kind}</span>
        <span className="tf-meta">
          {item.attr ? `${item.attr} · ` : ""}line {item.line}
          {dirty && (
            <button type="button" className="tf-revert" onClick={onRevert} title="Revert this change">
              ⟲ revert
            </button>
          )}
        </span>
      </div>

      {item.kind === "image" ? (
        <div className="tf-image">
          <div className="tf-thumb">
            {imgError ? (
              <span>no preview</span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl(value)} alt="" onError={() => setImgError(true)} />
            )}
          </div>
          <div className="tf-image-controls">
            <input
              className="tf-input"
              value={value}
              placeholder="/images/photo.webp or https://…"
              onChange={(e) => {
                setImgError(false);
                onChange(e.target.value);
              }}
            />
            <div className="row">
              <label className="tf-upload">
                ⬆ Upload
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onUpload(f);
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
                    src={previewUrl(url)}
                    alt=""
                    title={url}
                    onClick={() => {
                      setImgError(false);
                      onChange(url);
                      setShowLib(false);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : item.kind === "color" ? (
        <div className="tf-color">
          <input
            type="color"
            className="tf-color-swatch"
            value={HEX_RE.test(value) ? value : "#000000"}
            onChange={(e) => onChange(e.target.value)}
          />
          <input className="tf-input" value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
      ) : (
        <textarea
          className="tf-textarea"
          rows={Math.min(6, Math.max(1, Math.ceil(value.length / 70)))}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

export default ThemeForgePanel;
