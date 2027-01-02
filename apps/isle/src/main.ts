import "./style.css";
import { freeReplaced } from "./shell/letgo";
freeReplaced();
// One page, three views: the island (default), the taskbar lyrics strip (`?view=taskbar`) and Isle's own cursor (`?view=hand`), each in its own window.
const view = new URLSearchParams(location.search).get("view");
if (view === "taskbar") void import("./taskbar");
else if (view === "hand") void import("./hand/hand");
else void import("./app");
