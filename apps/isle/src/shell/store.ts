// Small persisted state for pages and widgets. localStorage lives in the app's own webview data folder, so it survives
// restarts. Moves to JSON files via Rust before release (docs/isle/architecture.md, Data); the call sites stay the same.
export function load<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(`isle.${key}`); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
export function save<T>(key: string, value: T) {
  try { localStorage.setItem(`isle.${key}`, JSON.stringify(value)); } catch { /* storage full or private */ }
}
