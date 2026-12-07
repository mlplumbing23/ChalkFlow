# ChalkFlow Design System

Extracted from the hackathon prototypes in [`archive/`](../archive) (v1 → v5.1). The prototypes kept every value as inline Tailwind classes. This folder names those values so the app (and anything built next) uses one source of truth.

| File | What it holds |
| --- | --- |
| [`tokens.css`](tokens.css) | CSS custom properties: colors, surfaces, palettes, type, radius, elevation, motion, layout |
| [`components.css`](components.css) | `.cf-*` component classes + the surface classes (`.chalkboard-surface`, `.oak-frame`, `.notebook-surface`, `.notebook-frame`) |
| [`index.html`](index.html) | Living style guide. Open it in a browser (or `http://localhost:4317/design-system/`) |

## Principles

1. **Two tactile surfaces, one quiet chrome.** The chalkboard (green slate in an oak frame) and the notebook (ruled paper with a spiral binding) carry all the personality. The UI around them is plain dark warm-stone, so it never competes with them.
2. **Amber means "active".** The active tool, focus rings, resize handles, the selected tab and the selected swatch all use amber. Emerald means "confirm / done". Rose means "delete". Sky means "hover / selected on the canvas".
3. **Handwriting only on the surface.** Patrick Hand (chalk) and Caveat (ink) are for content on the canvas. All controls use Inter.
4. **Glass for floating things.** The toolbar, popovers, HUD and context menu are translucent with a backdrop blur, so the canvas stays visible underneath.

## Color

### Chrome
| Token | Value | Use |
| --- | --- | --- |
| `--cf-bg-app` | `#121417` | window |
| `--cf-bg-well` | `#101215` | area around the framed surface |
| `--cf-bg-panel` | `#181b20` | header, drawers, active tab |
| `--cf-bg-panel-sunken` | `#14171b` | drawer footers |
| `--cf-bg-inset` | `#0f1114` | segmented control, tab bar |
| `--cf-bg-raised` / `--cf-bg-popover` | `#1b1e23` / `#1e2228` | toolbar, menus, popovers |
| `--cf-bg-modal` | `#1c2026` | dialogs |
| `--cf-border` / `--cf-border-strong` | stone-800 / stone-700 | hairlines / inputs |
| `--cf-text` … `--cf-text-faint` | stone-100 → stone-500 | text ramp |

### Semantic
| Token | Value | Meaning |
| --- | --- | --- |
| `--cf-accent` | amber-400 `#fbbf24` | active, focus, handles |
| `--cf-success` | emerald-600 `#059669` | primary confirm |
| `--cf-danger` | rose-600 `#e11d48` | delete |
| `--cf-select` | sky-400 `#38bdf8` | canvas hover/selection glow |

### Drawing palettes
- **Chalk** (chalkboard): white `#f8fafc`, yellow `#fde047`, sky `#7dd3fc`, coral `#fda4af`, mint `#86efac`, lavender `#d8b4fe`
- **Ink** (notebook pen): black `#1e293b`, cobalt `#1d4ed8`, crimson `#dc2626`, emerald `#047857`, purple `#6d28d9`
- **Highlighter** (notebook): yellow `#fef08a`, pink `#f9a8d4`, lime `#bef264`, cyan `#67e8f9`, orange `#fdba74`

## Typography
| Role | Font | Size |
| --- | --- | --- |
| UI | Inter 400/500/600/700 | 12px default, 14px dialog titles |
| Eyebrow labels | Inter 600, uppercase, +0.05em | 10px |
| Hints / meta | Inter 400 | 11px, 9px micro |
| Metadata, counts, shortcuts | system mono | 10–11px |
| Chalk content | Patrick Hand + soft text-shadow | — |
| Notebook content | Caveat | — |

## Shape, elevation, motion
- Radius: 4 (tags) · 8 (buttons, inputs) · 12 (cards, tool buttons) · 16 (popovers, toolbar, modals) · full (avatars, swatches, chips)
- Shadows: `--cf-shadow-sm` for handles and avatars, `--cf-shadow-2xl` for anything floating
- Motion: 100ms for handles, 150ms for hovers and colors, 300ms for toasts. No bounce.

## Components
| Class | Notes |
| --- | --- |
| `.cf-btn` + `--ghost` `--accent` `--primary` `--danger` `--sm` `--icon` | Header and dialog buttons |
| `.cf-tool` (+ `.is-active`) | Floating tray tool buttons |
| `.cf-segment` (`.is-board` / `.is-notebook`) | Surface switcher |
| `.cf-tabbar`, `.cf-tab` (+ `.is-active`), `.cf-tab__dot`, `.cf-tab__close`, `.cf-tab--new` | Open project tabs |
| `.cf-card` (+ `.is-active`) | Drawer list rows: attendees, takeaways, projects, history |
| `.cf-tag`, `.cf-tag--muted`, `.cf-chip` | Labels and live counts |
| `.cf-input` | Text fields |
| `.cf-avatar`, `.cf-swatch` (+ `.is-active`) | People and colors |
| `.cf-glass`, `.cf-hud`, `.cf-modal`, `.cf-modal-backdrop` | Floating layers |
| `.cf-toast` (+ `--success`) | Notifications |
| `.resize-handle .rh-*`, `.board-item-hover`, `.connector-hit-path`, `.arrow-node-group` | Canvas affordances |

## Board element vocabulary
Shapes (box, circle, decision diamond, star), box cloud, scalloped polygon cloud, sticky note, sticker, attendee card, deliverable card, connector arrow with a slidable bend node, and freehand strokes (chalk, underline, ink, highlighter). Each element has 8 resize handles when selected.
