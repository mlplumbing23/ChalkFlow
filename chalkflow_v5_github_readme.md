# ChalkFlow v5

**A tactile, infinite-canvas task management and workflow tool built around a classic university lecture chalkboard and a spiral-bound personal notebook.**

[![Launch Interactive Prototype](./index.html)](./index.html)

---

## Overview

**ChalkFlow** bridges the gap between freeform visual brainstorming and structured task execution. Whether you are mapping out architecture alone, running a planning session with a team, or taking live meeting minutes, ChalkFlow lets you sketch with realistic multi-colored chalk, build branching workflow diagrams with slidable curved arrows, and turn transcribed meeting takeaways into scheduled deliverables and calendar invites (`.ics`) simply by dragging them next to an attendee.

---

## Core Features

### 1. Dual Tactile Surfaces
* **Master Chalkboard:** An oak-framed, unlimited slate-green canvas designed for group ideation and live meetings—complete with multi-color chalk sticks, a chalk underline accent tool, and a floating wooden chalk tray.
* **Personal Ruled Notebook:** One click switches your workspace into a spiral-bound ruled notebook with project tabs, fountain ink pens, and a multi-pass fluorescent highlighter (`Shift` + drag locks straight horizontal or vertical highlights).

### 2. Live Meeting Scribe & Proximity Auto-Assign
* **Attendee Roster & AI Takeaways:** Drag live meeting attendees from the left drawer and AI-transcribed deliverables from the right drawer directly onto the board.
* **Spatial Task Trigger:** Dropping or dragging a deliverable card near an attendee snaps a connector arrow between them, prompts for a due date and priority, and dispatches an email calendar invite.

### 3. Workflow Diagramming & Slidable Arrows
* **Solid & Translucent Shapes:** Create boxes, circles, decision diamonds, and stars where foreground text always renders cleanly on top.
* **Dual Cloud Callouts:** Choose between drag-to-size **Box Clouds** or click-by-click **Scalloped Polygon Clouds**.
* **8-Point Resize Handles:** Select any shape, cloud, sticker, or note to stretch or scale from any corner or edge.
* **Slidable, Bendable Arrows:** Draw free-floating arrows or snap connectors to shape edges. Every arrow includes a centered node you can slide along the shaft (`15%`–`85%`) to skew and sharpen the curve, or pull perpendicular to bend and snap straight.

### 4. Vector Precision & Fast Cleanup
* **4-Mode Eraser:** Choose between Fine (`8px`), Medium (`22px`), Wide (`46px`), or **⚡ Full Line** to delete an entire freehand vector stroke on contact.
* **Universal Selection & Context Menu:** Hover or click any shape, arrow, or freehand stroke to move, duplicate (`⌘D`), layer, or delete (`Del` / `⌘⌫`), backed by toolbar **Undo** (`Ctrl+Z` / `⌘Z`).

---

## Quick Start (Zero Dependencies)

ChalkFlow v5 is packaged as a standalone single-file web application (`index.html`) with no build step required:

1. **Run Locally:** Download `index.html` and double-click it to open in any modern browser (Chrome, Edge, Safari, Firefox).
2. **Host on GitHub Pages:**
   * Upload `index.html` and `README.md` to your GitHub repository.
   * Go to **Settings → Pages**, select the `main` branch (`/root`), and click **Save** for a live team URL.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| **`V`** | Select, Move & 8-Point Resize |
| **`H`** / **`Space + Drag`** | Pan Infinite Canvas |
| **`Scroll Wheel`** | Zoom In / Out |
| **`P`** | Chalk Stick / Fountain Pen |
| **`A`** | Freehand & Connector Arrow |
| **`E`** | Eraser Tool |
| **`Shift + Drag`** | Lock Straight Line (Chalk, Underline, Highlighter) |
| **`Ctrl+Z` / `⌘Z`** | Undo Last Action |
| **`⌘D`** | Duplicate Selected Item |
| **`Delete` / `⌘⌫`** | Delete Selected Item, Arrow, or Stroke |
| **`Right-Click`** | Open Contextual Actions Menu |

---

## Roadmap (Next Iterations)
* Real-time multi-user WebSocket/CRDT canvas sync
* Live speech-to-text meeting transcription feed
* Direct Google Calendar & Microsoft Outlook OAuth `.ics` dispatch