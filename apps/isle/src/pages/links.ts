// The list of connections in Settings: each with its tools, a switch and a way to remove it, and a place to paste a new one.
import type { Connection } from "../platform/links";
import { glyph } from "../shell/glyphs";
import { esc } from "../shell/ui";

const about = (l: Connection) => (l.error ? l.error : `${l.at ? `${l.at} · ` : ""}${l.tools.length ? `${l.tools.length} tool${l.tools.length > 1 ? "s" : ""}` : "no tools"}`);
export function linksHtml(list: Connection[], adding: boolean, dropping: string): string {
  const row = (l: Connection) => { const n = esc(l.name), id = `data-id="${esc(l.id)}"`; return `<div class="srow cnx${l.on ? "" : " off"}${l.error ? " bad" : ""}"><div class="what"><b>${n}</b><span${l.tools.length ? ` title="${esc(l.tools.map((t) => t.name).join(", ").slice(0, 600))}"` : ""}>${esc(about(l))}</span></div><div class="val">${l.error ? `<button class="chip sm" data-lnk="again" ${id}>Try again</button>` : ""}${dropping === l.id ? `<button class="chip sm warn" data-lnk="drop" ${id}>Remove</button>` : `<button class="ibtn" data-lnk="drop" ${id} aria-label="Remove ${n}" title="Remove">${glyph("trash")}</button>`}<button class="sw" role="switch" data-lnk="on" ${id} aria-checked="${l.on}" aria-label="Use ${n}"></button></div></div>`; };
  return `${list.map(row).join("")}<div class="srow cnxadd">${adding ? `<p class="cnxwait" role="status"><i></i>Connecting. The first time can take a minute, and may open your browser to sign in</p>` : `<div class="keyrow"><input class="stext" data-link placeholder="Paste its address, command or JSON" aria-label="Address, command or JSON of an MCP server" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="chip sm" data-addlink>Add</button></div><p>It gets what you ask of it, and a command runs on this computer. Add only what you trust. Keys stay in a private file here</p>`}</div>`;
}
