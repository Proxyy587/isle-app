import "./style.css";
// One page, two views: the island (default) and the taskbar lyrics strip (`?view=taskbar`, its own small window).
if (new URLSearchParams(location.search).get("view") === "taskbar") void import("./taskbar");
else void import("./app");
