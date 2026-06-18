/** Self-contained, scoped styles for the Theme Forge panel (no Tailwind needed). */
export const PANEL_CSS = `
.tf-root {
  --tf-bg: #0f141b;
  --tf-panel: #161e29;
  --tf-panel2: #1c2734;
  --tf-border: #2a3645;
  --tf-text: #e6edf3;
  --tf-muted: #93a1b5;
  --tf-accent: #10b981;
  --tf-accent2: #34d399;
  --tf-warn: #f59e0b;
  --tf-danger: #ef4444;
  color: var(--tf-text);
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  position: relative;
}
.tf-root * { box-sizing: border-box; }

.tf-header h2 { margin: 0 0 4px; font-size: 18px; }
.tf-header p { margin: 0 0 16px; color: var(--tf-muted); font-size: 13px; }

.tf-toolbar {
  position: sticky; top: 0; z-index: 5;
  display: flex; flex-wrap: wrap; gap: 10px; align-items: center;
  padding: 12px; margin-bottom: 16px;
  background: var(--tf-panel); border: 1px solid var(--tf-border); border-radius: 12px;
}
.tf-search {
  flex: 1; min-width: 180px;
  padding: 9px 12px; background: var(--tf-bg); color: var(--tf-text);
  border: 1px solid var(--tf-border); border-radius: 9px; font-size: 13px;
}
.tf-search:focus { outline: none; border-color: var(--tf-accent); }
.tf-filters { display: flex; gap: 6px; }
.tf-chip {
  background: var(--tf-bg); color: var(--tf-muted);
  border: 1px solid var(--tf-border); border-radius: 999px;
  padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
}
.tf-chip.active { background: var(--tf-accent); color: #052e21; border-color: var(--tf-accent); }
.tf-actions { display: flex; gap: 8px; align-items: center; margin-left: auto; }

.tf-btn {
  background: var(--tf-panel2); color: var(--tf-text);
  border: 1px solid var(--tf-border); border-radius: 9px;
  padding: 9px 15px; font-size: 13px; font-weight: 600; cursor: pointer; transition: 0.15s;
}
.tf-btn:hover:not(:disabled) { background: #243140; }
.tf-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.tf-btn.primary { background: var(--tf-accent); border-color: var(--tf-accent); color: #052e21; }
.tf-btn.primary:hover:not(:disabled) { background: var(--tf-accent2); }
.tf-btn.sm { padding: 5px 10px; font-size: 12px; }
.tf-badge {
  background: rgba(245,158,11,0.15); color: var(--tf-warn);
  border: 1px solid rgba(245,158,11,0.35); border-radius: 999px;
  padding: 5px 10px; font-size: 12px; font-weight: 600;
}

.tf-empty { display: grid; place-items: center; min-height: 220px; color: var(--tf-muted); gap: 14px; }
.tf-spinner { width: 30px; height: 30px; border: 3px solid var(--tf-border); border-top-color: var(--tf-accent); border-radius: 50%; animation: tf-spin 0.8s linear infinite; }
@keyframes tf-spin { to { transform: rotate(360deg); } }

.tf-group { margin-bottom: 30px; }
.tf-group > h3 { font-size: 13px; font-weight: 700; color: var(--tf-accent2); margin: 0 0 2px; font-family: ui-monospace, monospace; word-break: break-all; }
.tf-sub { font-size: 11px; color: var(--tf-muted); margin: 0 0 12px; }

.tf-item { background: var(--tf-panel); border: 1px solid var(--tf-border); border-radius: 11px; padding: 13px 15px; margin-bottom: 11px; }
.tf-item.dirty { border-color: var(--tf-warn); box-shadow: inset 3px 0 0 var(--tf-warn); }
.tf-item-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.tf-tag { font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; padding: 2px 8px; border-radius: 6px; }
.tf-tag.text { background: rgba(16,185,129,0.15); color: var(--tf-accent2); }
.tf-tag.image { background: rgba(99,102,241,0.18); color: #a5b4fc; }
.tf-meta { font-size: 11px; color: var(--tf-muted); font-family: ui-monospace, monospace; }

.tf-textarea, .tf-input {
  width: 100%; background: var(--tf-bg); color: var(--tf-text);
  border: 1px solid var(--tf-border); border-radius: 8px;
  padding: 10px 12px; font-family: inherit; font-size: 13.5px; line-height: 1.5; resize: vertical;
}
.tf-textarea:focus, .tf-input:focus { outline: none; border-color: var(--tf-accent); }

.tf-image { display: grid; grid-template-columns: 140px 1fr; gap: 16px; }
.tf-thumb { width: 140px; height: 100px; border-radius: 8px; border: 1px solid var(--tf-border); background: var(--tf-bg); display: grid; place-items: center; color: var(--tf-muted); font-size: 11px; overflow: hidden; }
.tf-thumb img { width: 100%; height: 100%; object-fit: cover; }
.tf-image-controls { display: flex; flex-direction: column; gap: 8px; }
.tf-upload { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; background: var(--tf-panel2); border: 1px dashed var(--tf-border); padding: 8px 14px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600; }
.tf-upload:hover { border-color: var(--tf-accent); }

.tf-console { position: fixed; bottom: 0; left: 0; right: 0; height: 280px; background: #06090d; border-top: 1px solid var(--tf-border); display: flex; flex-direction: column; z-index: 60; box-shadow: 0 -10px 30px rgba(0,0,0,0.4); }
.tf-console-head { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid var(--tf-border); background: var(--tf-panel); }
.tf-console-actions { margin-left: auto; display: flex; gap: 8px; }
.tf-console-log { margin: 0; padding: 14px 16px; overflow-y: auto; flex: 1; font-family: ui-monospace, "SF Mono", monospace; font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; color: #c9d4e0; }
.tf-console-log .err { color: #fca5a5; }
.tf-console-log .ok { color: var(--tf-accent2); }
.tf-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--tf-muted); }
.tf-dot.running { background: var(--tf-warn); animation: tf-pulse 1s infinite; }
.tf-dot.ok { background: var(--tf-accent); }
.tf-dot.fail { background: var(--tf-danger); }
@keyframes tf-pulse { 50% { opacity: 0.4; } }

.tf-toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: var(--tf-panel2); border: 1px solid var(--tf-border); padding: 12px 20px; border-radius: 10px; z-index: 70; font-weight: 600; font-size: 13px; box-shadow: 0 10px 30px rgba(0,0,0,0.35); }
.tf-toast.ok { border-color: var(--tf-accent); }
.tf-toast.err { border-color: var(--tf-danger); color: #fca5a5; }

/* View toggle */
.tf-viewtoggle { display: flex; gap: 6px; }

/* Visual editor */
.tf-visual { display: flex; flex-direction: column; gap: 12px; }
.tf-visual-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; background: var(--tf-panel); border: 1px solid var(--tf-border); border-radius: 10px; padding: 8px 10px; }
.tf-url-form { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 200px; }
.tf-url-prefix { font-size: 11px; color: var(--tf-muted); text-transform: uppercase; letter-spacing: 0.5px; }
.tf-url-input { flex: 1; }
.tf-devices { display: flex; gap: 6px; }
.tf-visual-stage { position: relative; display: flex; gap: 14px; align-items: flex-start; }
.tf-frame-wrap { flex: 1; margin: 0 auto; background: #fff; border: 1px solid var(--tf-border); border-radius: 12px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.25); transition: max-width 0.2s; }
.tf-frame { width: 100%; height: 72vh; border: 0; display: block; background: #fff; }

.tf-prop { width: 300px; flex-shrink: 0; position: sticky; top: 12px; background: var(--tf-panel); border: 1px solid var(--tf-border); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
.tf-prop-head { display: flex; align-items: center; justify-content: space-between; }
.tf-prop-thumb { width: 100%; height: 150px; object-fit: cover; border-radius: 8px; border: 1px solid var(--tf-border); background: var(--tf-bg); }
.tf-x { background: transparent; border: 0; color: var(--tf-muted); font-size: 22px; line-height: 1; cursor: pointer; padding: 0 4px; }
.tf-x:hover { color: var(--tf-text); }
.tf-hint { font-size: 11px; color: var(--tf-muted); margin: 0; }

/* Colors */
.tf-tag.color { background: rgba(244,114,182,0.18); color: #f9a8d4; }
.tf-color { display: flex; gap: 10px; align-items: center; }
.tf-color-swatch { width: 42px; height: 38px; padding: 0; border: 1px solid var(--tf-border); border-radius: 8px; background: transparent; cursor: pointer; }
.tf-color-swatch::-webkit-color-swatch { border: none; border-radius: 6px; }
.tf-color-swatch::-webkit-color-swatch-wrapper { padding: 2px; }
.tf-colors-panel { max-height: 72vh; overflow-y: auto; }
.tf-colors-list { display: flex; flex-direction: column; gap: 10px; }
.tf-color-row { display: flex; gap: 10px; align-items: center; }
.tf-color-meta { flex: 1; display: flex; flex-direction: column; gap: 3px; }

/* Revert link */
.tf-revert { background: transparent; border: 0; color: var(--tf-warn); font-size: 11px; cursor: pointer; margin-left: 8px; font-weight: 600; }
.tf-revert:hover { text-decoration: underline; }

/* Image library grid */
.tf-library { display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); gap: 6px; max-height: 220px; overflow-y: auto; padding: 6px; background: var(--tf-bg); border: 1px solid var(--tf-border); border-radius: 8px; margin-top: 4px; }
.tf-library img { width: 100%; height: 56px; object-fit: cover; border-radius: 6px; border: 1px solid var(--tf-border); cursor: pointer; transition: 0.12s; }
.tf-library img:hover { border-color: var(--tf-accent); transform: scale(1.04); }
`;
