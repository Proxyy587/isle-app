// One glyph set, drawn for Isle and the same on every system: a crisp outline over a softly filled body (class "b"), with the
// small parts solid (class "s"). Nothing is taken from another set.
//
// Whoever prefers their system's shapes picks them in Settings, Layout. In the Mac app those are Apple's own SF Symbols,
// asked from macOS while Isle runs; in the Windows app they come from the Segoe Fluent Icons font that Windows installs.
// Neither is bundled or shipped: their licences only allow use on their own platforms.
//
// A glyph is always the same <svg class="g g-name">. When system shapes are wanted, a small style sheet turns that element
// into a mask of the system's picture and hides the drawing, so nothing on screen has to be rebuilt.
import type { Bridge } from "../platform/bridge";

/** name: [SF Symbol, Segoe Fluent code point, own drawing on a 24 grid]. */
const G = {
  home: ["house", "E80F", '<path class="b" d="M4.4 11.3a2.6 2.6 0 0 1 .9-2l5-4.3a2.6 2.6 0 0 1 3.4 0l5 4.3a2.6 2.6 0 0 1 .9 2v6.1a2.9 2.9 0 0 1-2.9 2.9H7.3a2.9 2.9 0 0 1-2.9-2.9z"/><path d="M9.7 20.2v-3.4a2.3 2.3 0 0 1 4.6 0v3.4"/>'],
  clipboard: ["doc.on.clipboard", "E77F", '<rect class="b" x="4.8" y="4.6" width="14.4" height="16.2" rx="3.6"/><rect class="s" x="8.7" y="2.9" width="6.6" height="3.6" rx="1.6"/><path d="M8.6 11.4h6.8M8.6 15.4h4"/>'],
  shelf: ["tray.and.arrow.down", "E7B8", '<path class="b" d="M3.7 13.7h3.7c.8 0 1.4.5 1.7 1.2a3.15 3.15 0 0 0 5.8 0c.3-.7.9-1.2 1.7-1.2h3.7V17a3.4 3.4 0 0 1-3.4 3.4H7.1A3.4 3.4 0 0 1 3.7 17z"/><path d="M12 3.4v7M9 7.7l3 3 3-3"/>'],
  timer: ["timer", "E916", '<circle class="b" cx="12" cy="13.3" r="7.3"/><path d="M12 9.4v4l2.6 1.7M9.7 2.9h4.6M18.3 6.4l1.3-1.3"/>'],
  agents: ["sparkles.rectangle.stack", "E99A", '<rect class="b" x="4.2" y="7.7" width="15.6" height="12" rx="4.2"/><path d="M12 7.6V5.2M2.2 12.7v2.2M21.8 12.7v2.2M10 16.4c1.2.8 2.8.8 4 0"/><circle class="s" cx="12" cy="4" r="1.1"/><circle class="s" cx="9.2" cy="12.7" r=".7"/><circle class="s" cx="14.8" cy="12.7" r=".7"/>'],
  tools: ["wrench.and.screwdriver", "E90F", '<rect class="b" x="3.5" y="7.9" width="17" height="12" rx="3.4"/><path d="M8.4 7.7V6.6a2.5 2.5 0 0 1 2.5-2.5h2.2a2.5 2.5 0 0 1 2.5 2.5v1.1M3.7 13h6M14.3 13h6"/><rect class="s" x="10" y="11.5" width="4" height="3.2" rx="1.1"/>'],
  music: ["music.note", "EC4F", '<path d="M9.2 17.4V7.3a1.9 1.9 0 0 1 1.5-1.9l6.4-1.4a1.4 1.4 0 0 1 1.7 1.4v9.9M9.2 9.8l9.6-2.1"/><circle class="s" cx="6.7" cy="17.5" r="2.4"/><circle class="s" cx="16.3" cy="15.4" r="2.4"/>'],
  lyrics: ["quote.bubble", "E8BD", '<path class="b" d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.5L8 20.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M7.5 9.4h9M7.5 12.8h5.5"/>'],
  volume: ["speaker.wave.2", "E767", '<path class="b" d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M15.4 9a4 4 0 0 1 0 6M17.8 6.6a7.4 7.4 0 0 1 0 10.8"/>'],
  muted: ["speaker.slash", "E74F", '<path class="b" d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'],
  metronome: ["metronome", "E7F4", '<path class="b" d="M8.4 20h7.2a1 1 0 0 0 1-1.2L14 5.2a1 1 0 0 0-1-.8h-2a1 1 0 0 0-1 .8L7.4 18.8a1 1 0 0 0 1 1.2z"/><path d="M12 16l6.4-8.6M8.2 16h7.6"/>'],
  tuner: ["tuningfork", "E9E9", '<path d="M8 3.8v5.4a4 4 0 0 0 8 0V3.8M12 13.2v7"/>'],
  stopwatch: ["stopwatch", "E916", '<circle class="b" cx="12" cy="13.4" r="7"/><path d="M12 13.4V9.4M10 3.2h4M12 3.2v3.2M18 6.6l1.3 1.3"/>'],
  alarm: ["alarm", "E823", '<circle class="b" cx="12" cy="13" r="6.8"/><path d="M12 9.4V13l2.4 1.5M4.2 7.4 7.4 4.6M19.8 7.4l-3.2-2.8M7.2 18l-1.6 2M16.8 18l1.6 2"/>'],
  clock: ["clock", "E917", '<circle class="b" cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>'],
  focus: ["scope", "E890", '<circle class="b" cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.2"/>'],
  tasks: ["checklist", "E9D5", '<rect class="b" x="3.7" y="4" width="6" height="6" rx="1.9"/><path d="M5.4 7.1l1 1 1.7-2M13.2 7h7M13.2 17h7"/><rect class="b" x="3.7" y="14" width="6" height="6" rx="1.9"/>'],
  notes: ["note.text", "E70B", '<path class="b" d="M6.5 4h8L19 8.5V18a2 2 0 0 1-2 2H6.5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8.4 11.4h7M8.4 15h4.6"/>'],
  mic: ["mic", "E720", '<rect class="b" x="8.6" y="3" width="6.8" height="11.6" rx="3.4"/><path d="M5.4 11.6a6.6 6.6 0 0 0 13.2 0M12 18.3V21M9.4 21h5.2"/>'],
  micOff: ["mic.slash", "EC54", '<path d="M9 9.5v2a3 3 0 0 0 4.6 2.5M15 11V6.5a3 3 0 0 0-5.7-1.3"/><path d="M5.5 11.5A6.5 6.5 0 0 0 16 16.6M18.5 11.5c0 .9-.2 1.7-.5 2.5M12 18v3M4 4l16 16"/>'],
  camera: ["camera", "E722", '<path class="b" d="M4 8.2a2 2 0 0 1 2-2h1.6l1.2-1.6h6.4l1.2 1.6H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.4" r="3.4"/>'],
  alert: ["exclamationmark.bubble", "E7BA", '<path class="b" d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.5L8 20.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M12 8v3.6M12 14.2v.1"/>'],
  chart: ["chart.bar", "E9D2", '<rect class="b" x="4" y="12.4" width="4" height="7.6" rx="1.5"/><rect class="b" x="10" y="8.2" width="4" height="11.8" rx="1.5"/><rect class="s" x="16" y="4" width="4" height="16" rx="1.5"/>'],
  computer: ["laptopcomputer", "E977", '<rect class="b" x="5" y="5" width="14" height="10" rx="1.8"/><path d="M2.8 18.6h18.4"/>'],
  cpu: ["cpu", "E950", '<rect class="b" x="6" y="6" width="12" height="12" rx="2.6"/><rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1"/><path d="M9.4 3v3M14.6 3v3M9.4 18v3M14.6 18v3M3 9.4h3M3 14.6h3M18 9.4h3M18 14.6h3"/>'],
  awake: ["cup.and.saucer", "EC32", '<path class="b" d="M5 8.5h11.5V13a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"/><path d="M16.5 9.8h1.3a2.2 2.2 0 0 1 0 4.4h-1.5M4 20.6h13.5"/>'],
  bell: ["bell", "EA8F", '<path class="b" d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 1.7H4.4zM10 20.6h4"/>'],
  generate: ["dice", "E8B1", '<rect class="b" x="4.2" y="4.2" width="15.6" height="15.6" rx="4"/><circle class="s" cx="8.5" cy="8.5" r=".6"/><circle class="s" cx="15.5" cy="8.5" r=".6"/><circle class="s" cx="12" cy="12" r=".6"/><circle class="s" cx="8.5" cy="15.5" r=".6"/><circle class="s" cx="15.5" cy="15.5" r=".6"/>'],
  transform: ["arrow.triangle.2.circlepath", "E8AB", '<path d="M5 8h13M15 5l3 3-3 3M19 16H6M9 13l-3 3 3 3"/>'],
  colour: ["eyedropper", "EF3C", '<path class="b" d="M13 6.6l4.4 4.4-7.9 7.9-3.7.9-1.6-1.6.9-3.7z"/><path d="M11.8 5.4l6.8 6.8M15 8.6l2.4-2.4a2 2 0 0 0-2.8-2.8"/>'],
  prompter: ["text.alignleft", "E8E4", '<path d="M4.5 6.5h15M4.5 10.2h10M4.5 13.9h15M4.5 17.6h7"/>'],
  ready: ["checkmark.circle", "E930", '<circle class="b" cx="12" cy="12" r="8.4"/><path d="M8.2 12.4l2.7 2.7 5-5.6"/>'],
  gear: ["gearshape", "E713", '<path class="b" d="M10.08 5.79 10.49 3.23 13.51 3.23 13.92 5.79 15.03 6.25 17.14 4.73 19.27 6.86 17.75 8.97 18.21 10.08 20.77 10.49 20.77 13.51 18.21 13.92 17.75 15.03 19.27 17.14 17.14 19.27 15.03 17.75 13.92 18.21 13.51 20.77 10.49 20.77 10.08 18.21 8.97 17.75 6.86 19.27 4.73 17.14 6.25 15.03 5.79 13.92 3.23 13.51 3.23 10.49 5.79 10.08 6.25 8.97 4.73 6.86 6.86 4.73 8.97 6.25z"/><circle cx="12" cy="12" r="2.9"/>'],
  search: ["magnifyingglass", "E721", '<circle class="b" cx="10.8" cy="10.8" r="6.6"/><path d="M15.8 15.8 20.3 20.3"/>'],
  plus: ["plus", "E710", '<path d="M12 5v14M5 12h14"/>'],
  brightness: ["sun.max", "E706", '<circle class="b" cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'],
  battery: ["battery.75percent", "E83F", '<rect class="b" x="3" y="7.5" width="16" height="9" rx="2.6"/><path d="M21.2 10.6v2.8M6 10.5v3M9 10.5v3M12 10.5v3"/>'],
  charging: ["battery.100percent.bolt", "EA93", '<rect class="b" x="3" y="7.5" width="16" height="9" rx="2.6"/><path d="M21.2 10.6v2.8M11.6 9.2 9 12.4h4l-2.6 2.8"/>'],
  headphones: ["headphones", "E7F6", '<path class="b" d="M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15"/><rect x="3.8" y="13.6" width="4" height="6.2" rx="1.8"/><rect x="16.2" y="13.6" width="4" height="6.2" rx="1.8"/>'],
  calendar: ["calendar", "E787", '<rect class="b" x="4" y="5.4" width="16" height="14.6" rx="3"/><path d="M4 10h16M8.4 3.4v3.4M15.6 3.4v3.4"/>'],
  video: ["video", "E714", '<rect class="b" x="3.4" y="7" width="12" height="10" rx="2.6"/><path d="M15.4 11l5.2-3v8l-5.2-3z"/>'],
  shuffle: ["shuffle", "E8B1", '<path d="M3.5 7.5h3.2c4 0 5.4 9 9.6 9h4M3.5 16.5h3.2c1.6 0 2.8-1.4 3.8-3M13.2 9.6c.9-1.3 1.9-2.1 3.1-2.1h4M17.8 5l2.6 2.5-2.6 2.5M17.8 14l2.6 2.5-2.6 2.5"/>'],
  repeat: ["repeat", "E8EE", '<path d="M4.5 11V9.6a3 3 0 0 1 3-3h11M16 4l2.6 2.6L16 9.2M19.5 13v1.4a3 3 0 0 1-3 3h-11M8 20l-2.6-2.6L8 14.8"/>'],
  repeatone: ["repeat.1", "E8ED", '<path d="M4.5 11V9.6a3 3 0 0 1 3-3h11M16 4l2.6 2.6L16 9.2M19.5 13v1.4a3 3 0 0 1-3 3h-11M8 20l-2.6-2.6L8 14.8M11 10.6l1.4-.8v4.6"/>'],
  link: ["link", "E71B", '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1.200 1.200M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1.200-1.200"/>'],
  share: ["qrcode", "ED14", '<rect class="b" x="4" y="4" width="6.4" height="6.4" rx="1.8"/><rect x="13.600" y="4" width="6.4" height="6.4" rx="1.8"/><rect x="4" y="13.600" width="6.4" height="6.4" rx="1.8"/><path d="M14 14h2.200v2.200M19.800 14v.01M14 19.800v.01M17.200 19.800h2.600v-2.400"/>'],
  phone: ["iphone", "E8EA", '<rect class="b" x="7" y="3" width="10" height="18" rx="2.6"/><path d="M10.8 5.600h2.400"/>'],
  send: ["arrow.up", "E74A", '<path d="M12 19V5M6.500 10.500 12 5l5.500 5.500"/>'],
  receive: ["arrow.down", "E74B", '<path d="M12 5v14M6.500 13.500 12 19l5.500-5.500"/>'],
  wifi: ["wifi.slash", "EB5E", '<path d="M4.500 10.200a11 11 0 0 1 4-2.300M12.500 7a11 11 0 0 1 7 3.200M7.500 13.600a6.600 6.600 0 0 1 3.200-1.700M14.800 12.700a6.600 6.600 0 0 1 1.700.9M12 17.600h.01M5 4.500l14 15"/>'],
  x: ["xmark", "E711", '<path d="M7 7l10 10M17 7L7 17"/>'],
  check: ["checkmark", "E73E", '<path d="M5 12.5l4.5 4.5L19 7.5"/>'],
  trash: ["trash", "E74D", '<path class="b" d="M4.5 7h15M9.5 7V5.2a1.2 1.2 0 0 1 1.2-1.2h2.6a1.2 1.2 0 0 1 1.2 1.2V7M6.5 7l.9 11.4a1.8 1.8 0 0 0 1.8 1.6h5.6a1.8 1.8 0 0 0 1.8-1.6L17.5 7"/>'],
  undo: ["arrow.uturn.backward", "E7A7", '<path d="M8.5 5 4.5 9l4 4"/><path d="M4.5 9H14a5 5 0 0 1 0 10h-3"/>'],
  layout: ["square.grid.2x2", "ECA5", '<rect class="s" x="3.9" y="3.9" width="6.8" height="6.8" rx="2.2"/><rect class="b" x="13.3" y="3.9" width="6.8" height="6.8" rx="2.2"/><rect class="b" x="3.9" y="13.3" width="6.8" height="6.8" rx="2.2"/><rect class="s" x="13.3" y="13.3" width="6.8" height="6.8" rx="2.2"/>'],
  star: ["star", "E734", '<path class="b" d="M12 3.9l2.35 4.9 5.35.75-3.9 3.75.95 5.35L12 16.1l-4.75 2.55.95-5.35-3.9-3.75 5.35-.75z"/>'],
  bolt: ["bolt", "E945", '<path class="b" d="M13 3.5 5.5 13.5H11l-1 7 7.5-10H12z"/>'],
  book: ["book", "E82D", '<path class="b" d="M12 6.2C10 4.6 7 4.2 4 4.6v13.6c3-.4 6 0 8 1.6 2-1.6 5-2 8-1.6V4.6c-3-.4-6 0-8 1.6zM12 6.2v13.6"/>'],
  heart: ["heart", "EB51", '<path class="b" d="M12 19.6C5.6 15.4 3.6 12 3.6 9.2A4.5 4.5 0 0 1 12 6.8a4.5 4.5 0 0 1 8.4 2.4c0 2.8-2 6.2-8.4 10.4z"/>'],
  folder: ["folder", "E8B7", '<path class="b" d="M3.8 7.4A2 2 0 0 1 5.8 5.4h3.4l2 2.2h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5.8a2 2 0 0 1-2-2z"/>'],
  code: ["chevron.left.forwardslash.chevron.right", "E943", '<path d="M8 7.5 3.5 12 8 16.5M16 7.5l4.5 4.5-4.5 4.5M13.6 5.5l-3.2 13"/>'],
  moon: ["moon", "E708", '<path class="b" d="M19.6 14.6A8 8 0 0 1 9.4 4.4a8 8 0 1 0 10.2 10.2z"/>'],
  play: ["play.fill", "E768", '<path d="M7 4.5v15L19 12z"/>'],
  pause: ["pause.fill", "E769", '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>'],
  prev: ["backward.fill", "E892", '<path d="M7 5h2v14H7zM20 5v14L10 12z"/>'],
  next: ["forward.fill", "E893", '<path d="M15 5h2v14h-2zM4 5l10 7L4 19z"/>'],
  expand: ["arrow.up.left.and.arrow.down.right", "E740", '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'],
  collapse: ["arrow.down.right.and.arrow.up.left", "E73F", '<path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/>'],
  copy: ["doc.on.doc", "E8C8", '<rect class="b" x="8.6" y="8.6" width="11.4" height="11.4" rx="2.6"/><path d="M15.4 8.6V6.4A2.4 2.4 0 0 0 13 4H6.4A2.4 2.4 0 0 0 4 6.4V13a2.4 2.4 0 0 0 2.4 2.4h2.2"/>'],
  pin: ["pin", "E718", '<path d="M8.5 4h7M10 4v5.5L7 13v1.5h10V13l-3-3.5V4M12 14.5V20"/>'],
  list: ["list.bullet", "EA37", '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>'],
  power: ["power", "E7E8", '<path d="M12 3v8M7.2 6.5a7 7 0 1 0 9.6 0"/>'],
  left: ["chevron.left", "E76B", '<path d="M14.5 6 8.5 12l6 6"/>'],
  right: ["chevron.right", "E76C", '<path d="M9.5 6l6 6-6 6"/>'],
  cursor: ["cursorarrow", "E7C9", '<path class="b" d="M6 4.5l11.5 5.6-5 1.6-1.6 5z"/>'],
  wand: ["wand.and.stars", "E771", '<path class="b" d="M5.200 20.300l-1.500-1.500L14.300 8.200l1.500 1.500z"/><path d="M12.300 10.200l1.500 1.500M17.500 3.500v4M15.500 5.500h4M19.500 11.500v3M18 13h3M9.500 3.800v2.400M8.300 5h2.400"/>'],
  palette: ["paintpalette", "E790", '<path class="b" d="M12 4a8 8 0 1 0 0 16c1.3 0 1.7-.9 1.2-1.8-.5-1.1.2-2.2 1.5-2.2H17a3 3 0 0 0 3-3c0-4-3.6-7-8-7z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="8" r="1"/><circle cx="16" cy="10.5" r="1"/>'],
  panel: ["sidebar.left", "E90C", '<rect class="b" x="4" y="5" width="16" height="14" rx="3"/><path d="M4 10h16M10 10v9"/>'],
  wave: ["wind", "E9E9", '<path d="M3 12c2-5 4-5 6 0s4 5 6 0 4-5 6 0"/>'],
  sun: ["sun.max", "E706", '<circle class="b" cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'],
  feel: ["hand.tap", "E877", '<path d="M12 3v3M12 18v3M3 12h3M18 12h3"/><circle cx="12" cy="12" r="3.2"/>'],
  message: ["bubble.left", "E8BD", '<path class="b" d="M6.4 5h11.2A2.4 2.4 0 0 1 20 7.400v6.700a2.4 2.4 0 0 1-2.400 2.400h-5.300L8 20v-3.500H6.400A2.4 2.4 0 0 1 4 14.100V7.400A2.4 2.4 0 0 1 6.400 5z"/><path d="M8.200 9.300h7.600M8.200 12.300h4.600"/>'],
  card: ["creditcard", "E8C7", '<rect class="b" x="3.2" y="5.400" width="17.600" height="13.200" rx="3.200"/><path d="M3.400 10h17.200M7 14.600h3.400"/>'],
  info: ["info.circle", "E946", '<circle class="b" cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.1"/>'],
} as const;
export type GlyphName = keyof typeof G;
export const GLYPHS = Object.keys(G) as GlyphName[];

/** The ones offered as a screen's icon. */
export const SCREEN_GLYPHS: GlyphName[] = ["home", "layout", "music", "clipboard", "shelf", "folder", "timer", "alarm", "clock", "tasks", "notes", "book", "agents", "code", "chart", "tools", "bolt", "computer", "camera", "mic", "prompter", "metronome", "focus", "moon", "star", "heart", "awake", "bell"];

export const glyph = (n: GlyphName) => `<svg class="g g-${n}" viewBox="0 0 24 24" aria-hidden="true">${G[n][2]}</svg>`;

/** Draw one character of an icon font to a picture. Null when the font has no such character (it would show a box). */
function fromFont(font: string, code: string): string | null {
  const c = document.createElement("canvas"); c.width = c.height = 96;
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) return null;
  const draw = (f: string) => { g.clearRect(0, 0, 96, 96); g.font = `80px ${f}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String.fromCharCode(parseInt(code, 16)), 48, 48); return c.toDataURL(); };
  const missing = draw("sans-serif"), got = draw(font);
  return got === missing ? null : got;
}

/** Shapes too fine for the coarse grid, drawn plainer for it. */
const PLAIN: Partial<Record<GlyphName, string>> = {
  gear: '<circle cx="12" cy="12" r="5" stroke-width="3.4"/><path stroke-width="3.4" stroke-linecap="butt" d="M12 1.6v4M12 18.4v4M1.6 12h4M18.4 12h4M4.6 4.6l2.9 2.9M16.5 16.5l2.9 2.9M4.6 19.4l2.9-2.9M16.5 7.5l2.9-2.9"/>',
  tools: '<path stroke-width="4.2" stroke-linecap="butt" d="M3.4 20.6 13.2 10.8"/><path stroke-width="3.4" stroke-linecap="butt" d="M16.6 2.9A5 5 0 1 0 21.1 7.4"/>',
};
const asPicture = (n: GlyphName) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2.3" stroke-linecap="square" stroke-linejoin="miter">${PLAIN[n] ?? G[n][2]}</svg>`)}`;
let pixelled = false;
/** The same glyphs as pixel art, for the themes that are drawn in dots: each picture is laid on a coarse grid, and a square
 *  is on when enough of it is covered. Made once, the first time such a theme is chosen. */
export async function usePixelGlyphs(): Promise<void> {
  if (pixelled) return; pixelled = true; const N = 17, Z = 6, big = document.createElement("canvas"), out = document.createElement("canvas"); big.width = big.height = 96; out.width = out.height = N * Z;
  const g = big.getContext("2d", { willReadFrequently: true }), o = out.getContext("2d"); if (!g || !o) return;
  const rules: string[] = [];
  for (const n of GLYPHS) {
    const im = new Image(); im.src = asPicture(n); try { await im.decode(); } catch { continue; }
    g.clearRect(0, 0, 96, 96); g.drawImage(im, 0, 0, 96, 96); const a = g.getImageData(0, 0, 96, 96).data; o.clearRect(0, 0, N * Z, N * Z); let any = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let sum = 0, k = 0; for (let j = Math.floor((y * 96) / N); j < ((y + 1) * 96) / N; j++) for (let i = Math.floor((x * 96) / N); i < ((x + 1) * 96) / N; i++) { sum += a[(j * 96 + i) * 4 + 3]!; k++; } if (sum / k > 255 * 0.46) { o.fillRect(x * Z, y * Z, Z, Z); any++; } }
    if (any > 5) { const u = out.toDataURL(); rules.push(`html:is([data-theme=harbour],[data-theme=pixel]) svg.g-${n}{background:currentColor;-webkit-mask:url("${u}") center/contain no-repeat;mask:url("${u}") center/contain no-repeat}html:is([data-theme=harbour],[data-theme=pixel]) svg.g-${n}>*{display:none}`); }
  }
  const style = document.createElement("style"); style.textContent = rules.join(""); document.head.append(style);
}

let asked = false;
/** Ask the system for its own shapes, to be shown while `data-icons` on the page says "system". Asked once. */
export async function useSystemGlyphs(bridge: Pick<Bridge, "capabilities" | "symbols">): Promise<void> {
  if (asked) return; asked = true;
  const c = await bridge.capabilities(); if (!c.glyphs || c.glyphs === "own") return;
  let got: Record<string, string> = {};
  if (c.glyphs === "symbols") { const byName = await bridge.symbols([...new Set(GLYPHS.map((n) => G[n][0]))]); got = Object.fromEntries(GLYPHS.map((n) => [n, byName[G[n][0]] ?? ""])); }
  else {
    const font = '"Segoe Fluent Icons", "Segoe MDL2 Assets"';
    for (const n of GLYPHS) got[n] = fromFont(font, G[n][1]) ?? "";
  }
  const have = GLYPHS.filter((n) => got[n]); if (!have.length) return;
  const style = document.createElement("style");
  style.textContent = have.map((n) => `html[data-icons=system] svg.g-${n}{background:currentColor;-webkit-mask:url("${got[n]}") center/contain no-repeat;mask:url("${got[n]}") center/contain no-repeat}html[data-icons=system] svg.g-${n}>*{display:none}`).join("");
  document.head.append(style);
  document.documentElement.dataset.glyphs = c.glyphs;
}
