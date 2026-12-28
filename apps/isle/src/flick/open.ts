// One of Flick's tools by name (from the search): with the files picked on the shelf when it takes them, else as it is.
import type { PageCtx } from "../pages/types";
import { shelfPicked } from "../pages/shelf";
import { bridge } from "../platform/bridge";
import { actionFor, type Tool } from "./find";
import { send, siteOf } from "./jobs";

export async function openTool(t: Tool, ctx: PageCtx) {
  const paths = shelfPicked(), action = actionFor(t, paths); if (!action) { bridge.open(siteOf(t.id)); return; }
  const r = await send({ action, web: t.id, paths, label: t.name }); ctx.toast(r.how === "bad" ? r.why : `${t.name} is open in ${r.how === "sent" ? "Flick" : "your browser"}`);
}
