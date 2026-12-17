import { mountBoard } from "../shell/board";
import { TOOLS_DEFAULT } from "../widgets/registry";
import "../widgets/core";
import type { Page } from "./types";

// Tools: a widget board like Home, without the player. Audio, Camera, Notifications and Agents sit here by default;
// right-click to rearrange or add anything else.
export const tools: Page = {
  id: "tools", name: "Tools", icon: "tools", width: 520, xl: 680,
  mount(el, ctx) {
    const b = mountBoard(el, ctx, { id: "tools", defaults: TOOLS_DEFAULT });
    return () => b.dispose();
  },
};
