// Connections, page side: tools of other services and programs over MCP (src-tauri/src/brain/links.rs keeps and runs them).
export interface LinkTool { name: string; about: string; /** What it takes, in one line. */ args: string; /** It says that it only reads. */ reads: boolean; /** It says whether it does at all. */ told: boolean }
export interface Connection { id: string; name: string; on: boolean; /** The program or the host, never a key. */ at: string; tools: LinkTool[]; error: string }
export interface Links {
  all(): Promise<Connection[]>;
  /** What the person pasted: an address, a command or JSON. Gives the names of what was added. */
  add(text: string): Promise<string[]>;
  set(id: string, on: boolean): Promise<void>;
  remove(id: string): Promise<void>;
  /** Start it again and ask what it can do. */
  check(id: string): Promise<void>;
  call(id: string, tool: string, args: Record<string, unknown>): Promise<{ ok: boolean; text: string }>;
}
type Call = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
export const nativeLinks = (call: Call): Links => ({
  all: () => call("links_all"), add: (text) => call("link_add", { text }), set: (id, on) => call("link_set", { id, on }), remove: (id) => call("link_remove", { id }),
  check: (id) => call("link_check", { id }), call: (id, tool, args) => call("link_call", { id, tool, args }),
});

const t = (name: string, about: string, args: string, reads: boolean): LinkTool => ({ name, about, args, reads, told: true });
/** For the browser: nothing is started and nothing is sent. */
export function demoLinks(did: string[]): Links & { list: Connection[]; answer: string } {
  const me = {
    list: [] as Connection[], answer: "Trip to Lisbon, last edited today",
    all: async () => structuredClone(me.list),
    add: async (text: string) => {
      const name = /notion/i.test(text) ? "Notion" : /github/i.test(text) ? "GitHub" : ""; await new Promise((r) => setTimeout(r, 60)); if (!name) throw "Paste its address, its command or its JSON";
      const tools = name === "Notion" ? [t("search", "Search pages and databases", "query, limit?: number", true), t("create_page", "Create a page", "title, text?", false)] : [t("list_issues", "List the issues of a repository", 'repo, state?: "open"|"closed"', true), t("create_issue", "Open a new issue", "repo, title, body?", false)];
      me.list = [...me.list.filter((l) => l.name !== name), { id: name.toLowerCase(), name, on: true, at: `mcp.${name.toLowerCase()}.com`, tools, error: "" }]; return [name];
    },
    set: async (id: string, on: boolean) => { me.list = me.list.map((l) => (l.id === id ? { ...l, on } : l)); }, remove: async (id: string) => { me.list = me.list.filter((l) => l.id !== id); }, check: async () => {},
    call: async (id: string, tool: string, args: Record<string, unknown>) => { did.push(`mcp ${id} ${tool} ${JSON.stringify(args)}`); return { ok: true, text: me.answer }; },
  };
  return me;
}
