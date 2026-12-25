import { register } from "./registry";

// Calendar: what is next today, from the calendars this computer already has.
register({ id: "calendar", mount(el) { el.innerHTML = `<span class="w-head">Calendar</span>`; return () => {}; } });
