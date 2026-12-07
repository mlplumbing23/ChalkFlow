# ChalkFlow

A chalkboard + notebook workspace for planning, workflow diagrams and meetings, running as a local app on your computer. Projects open in tabs, save automatically to disk, and keep a history of checkpoints you can restore.

## Install on Windows

You need [Node.js](https://nodejs.org) 18 or newer. Keep this folder outside Google Drive / OneDrive (for example `C:\Users\<you>\ChalkFlow`), then run once:

```powershell
powershell -ExecutionPolicy Bypass -File tools\install-windows.ps1
```

This adds a **ChalkFlow** shortcut to the Desktop and Start menu, and a **ChalkFlow Server** entry to your Startup folder, so the server runs quietly (no window) every time you sign in. No admin rights needed. Server output goes to `data\server.log`.

Then open ChalkFlow and click **App available → Install** in the Edge address bar (Chrome: the install icon, or ⋮ → Cast, save and share → Install page as app). That gives ChalkFlow its own taskbar icon and an entry in Windows Settings → Apps.

To remove the shortcuts and startup entry: `powershell -ExecutionPolicy Bypass -File tools\install-windows.ps1 -Uninstall` (your projects in `data\` are kept).

## Launch without installing

- **Windows:** double-click **`Launch ChalkFlow.cmd`**. The app opens in its own window. Close the black server window to stop ChalkFlow.
- **Any OS:** run `npm start` (or `node server.js --open`) in this folder.

The app runs at `http://localhost:4317/app/` and only listens on your own machine. To use a different port: `PORT=5000 node server.js` (PowerShell: `$env:PORT=5000; node server.js`).

The design system is at `http://localhost:4317/design-system/`.

> The page loads Tailwind and Google Fonts from their CDNs, so the first launch needs an internet connection. Your projects never leave your machine.

## Working in ChalkFlow

| Where | What |
| --- | --- |
| **Tab strip** (under the header) | Your open projects. `+` makes a new one. `×` or middle-click closes a tab. Open tabs come back the next time you launch. |
| **Projects** (header, right) | Open tabs, every project (search, duplicate, trash), recently closed tabs to reopen, import/export, and **Examples**. |
| **History** (header) | Checkpoints for the current project: restore one, or open it as a separate copy. `Ctrl+S` saves a named checkpoint. Checkpoints are also made automatically every 10 minutes of editing, when you close a tab, and before any restore or reset. |
| **Project name** (header, left) | Click to rename. |
| **Chalkboard / Notebook** | Switch surfaces. Each project remembers which one you were on. |
| **Meeting panels** | Attendees (left) and takeaways (right). Type `Name, Role <email>` to add a person, `Tag: action item` to add a takeaway, then drag them onto the board. Dropping a deliverable next to a person opens the assignment dialog, which can download a calendar invite (`.ics`) you can open in Outlook or Google Calendar. |

New projects start **blank**. The original hackathon pitch board is kept as **Product Pitch (example)** under Projects → Examples, and as a template in the New project dialog. It opens in its own tab, and **Reset** puts it back to the original.

Canvas shortcuts: `V` select · `H` or `Space`+drag pan · scroll to zoom · `P` chalk/pen · `A` arrow · `E` eraser · `Shift`+drag straight line · `Ctrl+Z` undo · `Ctrl+D` duplicate · `Del` delete · right-click for actions.

## Where your work is saved

```
data/
  projects/<id>.json   one file per project: the board plus its checkpoint history
  workspace.json       open tabs, active tab, recently closed
  trash/               projects you trash are moved here, not deleted
```

`data/` is in `.gitignore`, so your projects are not committed. Back it up like any folder, or use **History → Export** to save one project as a `.chalkflow.json` file (and **Projects → Import** to bring it back). If you open `app/index.html` directly without the server, projects are kept in the browser's storage instead.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | The app: `index.html`, `js/board.js` (canvas engine), `js/workspace.js` (tabs, projects, history), `js/store.js` (storage), `js/templates.js` (Blank + Product Pitch example) |
| `design-system/` | Tokens, components, living style guide, and [`DESIGN_SYSTEM.md`](design-system/DESIGN_SYSTEM.md) |
| `server.js` | Zero-dependency local server and JSON storage API |
| `archive/` | The hackathon prototypes (v1 → v5.1), unchanged, for reference |

## Hosted copy (Vercel)

The repo also deploys to Vercel as a static site. `.vercelignore` keeps `server.js` out of that deploy, because Vercel would run it as a serverless function, which can't write to `data/` and crashes. The hosted copy saves projects in your browser's storage rather than on disk, so use the local app for your real work.
