/**
 * ChalkFlow board engine (from prototype v5.1)
 * - Universal selection & hover: STATE.selection = { kind: 'element' | 'connector' | 'stroke', id } | null
 * - Dual-mode arrows: free-floating curved arrows, or edge-snapped connectors between board items.
 * - Project-scoped: the workspace (workspace.js) calls ChalkBoard.load(board) / ChalkBoard.serialize().
 */

const STATE = {
  surfaceMode: 'chalkboard', // 'chalkboard' | 'notebook'
  tool: 'select', // 'select' | 'pan' | 'chalk' | 'underline' | 'highlighter' | 'arrow' | 'cloud-poly' | 'cloud-box' | 'eraser'
  eraserMode: 'medium', // 'fine' (8px) | 'medium' (22px) | 'broad' (46px) | 'stroke' (whole-line touch delete)
  activeColor: '#f8fafc',
  shapeFilled: true,
  pan: { x: -40, y: -30 },
  zoom: 1,
  isSpacePressed: false,
  isPanning: false,
  panStart: { x: 0, y: 0 },
  meetingPanels: false,

  // Vector strokes & undo history
  strokes: [], // { id, surface, tool, color, width, alpha, points: [{x,y}], hoverMode?: string | null }
  activeStroke: null,
  draggingStroke: null,
  isEraserDragging: false,
  undoStack: [],

  // Dual Cloud interactive drafts
  polyCloudDraft: null, // { points: [{x,y}], cursorPt: {x,y}, nearStart: boolean }
  boxCloudDraft: null,  // { startX, startY, currX, currY }

  // Arrows & Unified Selection
  tempArrow: null,
  selection: null,
  pendingAssignment: null,
  assignedTasks: [],
  elements: [],
  connectors: [] // { id, fromId?, toId?, startPt?, endPt?, color, slideT, perpBend }
};

const CHALK_PALETTE = [
  { name: 'Chalk White', hex: '#f8fafc' },
  { name: 'Lecture Yellow', hex: '#fde047' },
  { name: 'Sky Chalk', hex: '#7dd3fc' },
  { name: 'Coral Chalk', hex: '#fda4af' },
  { name: 'Mint Chalk', hex: '#86efac' },
  { name: 'Lavender Chalk', hex: '#d8b4fe' }
];

const INK_PALETTE = [
  { name: 'Fountain Black', hex: '#1e293b' },
  { name: 'Cobalt Blue', hex: '#1d4ed8' },
  { name: 'Crimson Red', hex: '#dc2626' },
  { name: 'Emerald Ink', hex: '#047857' },
  { name: 'Royal Purple', hex: '#6d28d9' }
];

const HIGHLIGHTER_PALETTE = [
  { name: 'Fluorescent Yellow', hex: '#fef08a' },
  { name: 'Neon Pink', hex: '#f9a8d4' },
  { name: 'Electric Lime', hex: '#bef264' },
  { name: 'Ice Cyan', hex: '#67e8f9' },
  { name: 'Bright Orange', hex: '#fdba74' }
];

const BADGE_COLORS = ['bg-rose-600', 'bg-sky-600', 'bg-emerald-600', 'bg-purple-600', 'bg-amber-600', 'bg-teal-600', 'bg-indigo-600', 'bg-pink-600'];

// Project-scoped people & takeaways (replaced on every ChalkBoard.load)
let ATTENDEES = [];
let TAKEAWAYS = [];

// DOM References
const viewport = document.getElementById('canvasViewport');
const world = document.getElementById('infiniteWorld');
const freehandCanvas = document.getElementById('freehandCanvas');
const ctx = freehandCanvas.getContext('2d');
const connectorsSvg = document.getElementById('connectorsSvg');
const connectorsGroup = document.getElementById('connectorsGroup');
const tempConnectorGroup = document.getElementById('tempConnectorGroup');
const elementsLayer = document.getElementById('elementsLayer');
const surfaceFrame = document.getElementById('surfaceFrame');
const contextMenu = document.getElementById('contextMenu');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Initialize the board engine; the workspace loads a project into it afterwards.
window.addEventListener('DOMContentLoaded', () => {
  renderActivePalette();
  renderAttendeesSidebar();
  renderTakeawaysSidebar();
  buildNotebookSpiral();
  setupCanvasInteractions();
  setupContextMenuSystem();
  setupKeyboardShortcuts();
  updateWorldTransform();

  const future = new Date();
  future.setDate(future.getDate() + 3);
  document.getElementById('modalDueDate').value = future.toISOString().split('T')[0];

  if (window.Workspace) window.Workspace.init();
});

function buildNotebookSpiral() {
  const spiral = document.getElementById('notebookSpiral');
  spiral.innerHTML = Array.from({ length: 24 }).map(() =>
    `<div class="w-5 h-2.5 rounded-full bg-gradient-to-r from-stone-500 via-stone-200 to-stone-600 shadow"></div>`
  ).join('');
}

/**
 * Surface Mode Switcher: Chalkboard vs Ruled Notebook
 */
function switchSurfaceMode(mode) {
  STATE.surfaceMode = mode;
  const btnBoard = document.getElementById('btnMasterBoard');
  const btnNote = document.getElementById('btnPersonalNotebook');
  const spiral = document.getElementById('notebookSpiral');
  const btnUnderline = document.getElementById('btnChalkUnderline');
  const btnHighlighter = document.getElementById('btnNotebookHighlighter');

  if (mode === 'chalkboard') {
    btnBoard.classList.add('is-board');
    btnNote.classList.remove('is-notebook');
    surfaceFrame.className = 'w-full h-full relative oak-frame rounded-xl overflow-hidden flex flex-col';
    viewport.classList.remove('notebook-surface');
    viewport.classList.add('chalkboard-surface');
    spiral.classList.add('hidden');
    spiral.classList.remove('flex');

    btnUnderline.classList.remove('hidden');
    btnHighlighter.classList.add('hidden');
    if (STATE.tool === 'highlighter') setTool('underline');
    STATE.activeColor = CHALK_PALETTE[0].hex;
  } else {
    btnNote.classList.add('is-notebook');
    btnBoard.classList.remove('is-board');
    surfaceFrame.className = 'w-full h-full relative notebook-frame overflow-hidden flex flex-col';
    viewport.classList.remove('chalkboard-surface');
    viewport.classList.add('notebook-surface');
    spiral.classList.remove('hidden');
    spiral.classList.add('flex');

    btnUnderline.classList.add('hidden');
    btnHighlighter.classList.remove('hidden');
    if (STATE.tool === 'underline') setTool('highlighter');
    STATE.activeColor = STATE.tool === 'highlighter' ? HIGHLIGHTER_PALETTE[0].hex : INK_PALETTE[0].hex;
  }

  const sub = document.getElementById('workspaceSubtitle');
  if (sub) sub.textContent = mode === 'chalkboard' ? 'Chalkboard' : 'Notebook';

  renderActivePalette();
  renderElements();
  renderConnectors();
  redrawAllStrokes();
}

function setMeetingPanels(show) {
  STATE.meetingPanels = !!show;
  const left = document.getElementById('leftAttendeesDrawer');
  const right = document.getElementById('rightTakeawaysDrawer');
  const btn = document.getElementById('btnToggleMeeting');
  left.classList.toggle('hidden', !show);
  right.classList.toggle('hidden', !show);
  btn.classList.toggle('cf-btn--accent', !!show);
  btn.querySelector('.meeting-dot').classList.toggle('animate-pulse', !!show);
}

function toggleMeetingMode() {
  setMeetingPanels(!STATE.meetingPanels);
}
/**
 * Dynamic Color Swatches (Chalk vs Ink vs Fluorescent Highlighter)
 */
function renderActivePalette() {
  let palette = CHALK_PALETTE;
  if (STATE.surfaceMode === 'notebook') {
    palette = STATE.tool === 'highlighter' ? HIGHLIGHTER_PALETTE : INK_PALETTE;
  }

  if (!palette.some(c => c.hex === STATE.activeColor)) {
    STATE.activeColor = palette[0].hex;
  }

  const container = document.getElementById('colorPaletteContainer');
  container.innerHTML = palette.map(c => {
    const active = c.hex.toLowerCase() === STATE.activeColor.toLowerCase();
    return `
      <button
        onclick="selectColor('${c.hex}')"
        title="${c.name}"
        style="background-color: ${c.hex};"
        class="w-5 h-5 rounded-full transition-transform ${active ? 'scale-125 ring-2 ring-amber-400 ring-offset-2 ring-offset-[#1b1e23]' : 'opacity-85 hover:opacity-100 hover:scale-110'}"
      ></button>
    `;
  }).join('');
}

function selectColor(hex) {
  STATE.activeColor = hex;
  renderActivePalette();
  if (STATE.selection && STATE.selection.kind === 'element') {
    const el = STATE.elements.find(item => item.id === STATE.selection.id);
    if (el && ['shape', 'cloud', 'cloud-poly', 'note'].includes(el.type)) {
      el.data.color = hex;
      renderElements();
    }
  } else if (STATE.selection && STATE.selection.kind === 'connector') {
    const conn = STATE.connectors.find(c => c.id === STATE.selection.id);
    if (conn) {
      conn.color = hex;
      renderConnectors();
    }
  }
}

/**
 * Tool Selection & Popovers
 */
function setTool(tool) {
  STATE.tool = tool;
  STATE.polyCloudDraft = null;
  STATE.boxCloudDraft = null;
  tempConnectorGroup.innerHTML = '';
  closePopovers();
  renderActivePalette();
  updateToolUI();
}

function updateToolUI() {
  document.querySelectorAll('.tool-btn').forEach(btn => {
    const t = btn.getAttribute('data-tool');
    const isMatch = t === STATE.tool || (t === 'cloud' && (STATE.tool === 'cloud-poly' || STATE.tool === 'cloud-box'));
    if (isMatch) {
      btn.classList.add('bg-amber-500/20', 'text-amber-300', 'border', 'border-amber-400/50');
      btn.classList.remove('text-stone-300');
    } else {
      btn.classList.remove('bg-amber-500/20', 'text-amber-300', 'border', 'border-amber-400/50');
      btn.classList.add('text-stone-300');
    }
  });

  const labels = {
    select: ['Move, Select & Resize', 'Click any arrow to select • Slide the centered node along the arrow or pull up/down to bend & straighten'],
    pan: ['Pan Infinite Canvas', 'Drag anywhere to pan • Scroll to zoom'],
    chalk: [STATE.surfaceMode === 'chalkboard' ? 'Chalk Stick' : 'Fountain Ink Pen', 'Hold Shift for straight lines • Ctrl+Z / ⌘Z to Undo'],
    underline: ['Chalk Underline Accent', 'Draw crisp emphasis rules under chalk notes • Hold Shift to lock straight'],
    highlighter: ['Notebook Fluorescent Highlighter', 'Layer passes to darken • Hold Shift for straight vertical/horizontal'],
    arrow: ['Freehand & Connector Arrow', 'Draw free arrows anywhere or snap to shapes • Slide the centered node to skew & bend'],
    'cloud-poly': ['Free-Click Scalloped Cloud', 'Click vertices to trace cloud • Double-click or click near start to close'],
    'cloud-box': ['Drag Box Cloud Callout', 'Click & drag to size rectangular cloud • 8-point stretch handles'],
    eraser: [`Eraser (${STATE.eraserMode === 'stroke' ? '⚡ Whole Line' : STATE.eraserMode.toUpperCase()})`, STATE.eraserMode === 'stroke' ? 'Touch any drawn line to delete the entire stroke' : 'Drag to erase stroke segments']
  };

  const info = labels[STATE.tool] || [STATE.tool, ''];
  document.getElementById('activeToolLabel').textContent = `Tool: ${info[0]}`;
  document.getElementById('activeToolHint').textContent = info[1];

  if (STATE.tool === 'pan' || STATE.isSpacePressed) {
    viewport.style.cursor = 'grab';
  } else if (STATE.tool === 'select') {
    viewport.style.cursor = 'default';
  } else {
    viewport.style.cursor = 'crosshair';
  }
}

/**
 * Unified Selection Helper (Element, Arrow/Connector, or Freehand Stroke)
 */
function setSelection(sel) {
  STATE.selection = sel;
  const quickDel = document.getElementById('btnQuickDelete');
  if (sel) {
    quickDel.classList.remove('hidden');
    quickDel.classList.add('flex');
  } else {
    quickDel.classList.add('hidden');
    quickDel.classList.remove('flex');
  }
  renderElements();
  renderConnectors();
  redrawAllStrokes();
}

function deleteSelectedEntity() {
  if (!STATE.selection) return;
  const { kind, id } = STATE.selection;

  if (kind === 'element') {
    const el = STATE.elements.find(e => e.id === id);
    const linkedConns = STATE.connectors.filter(c => c.fromId === id || c.toId === id);
    if (el) {
      STATE.undoStack.push({ type: 'restore-element', element: JSON.parse(JSON.stringify(el)), connectors: JSON.parse(JSON.stringify(linkedConns)) });
    }
    STATE.elements = STATE.elements.filter(e => e.id !== id);
    STATE.connectors = STATE.connectors.filter(c => c.fromId !== id && c.toId !== id);
    showToast('Deleted board item', 'info');
  } else if (kind === 'connector') {
    const conn = STATE.connectors.find(c => c.id === id);
    if (conn) {
      STATE.undoStack.push({ type: 'restore-connector', connector: JSON.parse(JSON.stringify(conn)) });
    }
    STATE.connectors = STATE.connectors.filter(c => c.id !== id);
    showToast('Deleted arrow', 'info');
  } else if (kind === 'stroke') {
    const stroke = STATE.strokes.find(s => s.id === id);
    if (stroke) {
      STATE.undoStack.push({ type: 'restore-stroke', stroke: JSON.parse(JSON.stringify(stroke)) });
    }
    STATE.strokes = STATE.strokes.filter(s => s.id !== id);
    showToast('Deleted freehand stroke', 'info');
  }

  setSelection(null);
}

function closePopovers() {
  document.getElementById('eraserPopover').classList.add('hidden');
  document.getElementById('cloudPopover').classList.add('hidden');
  document.getElementById('shapePopover').classList.add('hidden');
  document.getElementById('stickerPopover').classList.add('hidden');
}

function toggleEraserPopover() {
  const pop = document.getElementById('eraserPopover');
  const wasHidden = pop.classList.contains('hidden');
  closePopovers();
  setTool('eraser');
  if (wasHidden) pop.classList.remove('hidden');
}

function setEraserMode(mode) {
  STATE.eraserMode = mode;
  document.querySelectorAll('.eraser-opt').forEach(btn => {
    btn.className = 'eraser-opt px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs flex items-center gap-1.5 text-stone-200';
  });
  const activeBtn = document.getElementById(`er-${mode}`);
  if (activeBtn) {
    activeBtn.className = 'eraser-opt px-2.5 py-1.5 rounded-xl bg-amber-500/20 text-amber-200 border border-amber-400/50 text-xs font-semibold flex items-center gap-1.5';
  }
  closePopovers();
  updateToolUI();
}

function toggleCloudPopover() {
  const pop = document.getElementById('cloudPopover');
  const wasHidden = pop.classList.contains('hidden');
  closePopovers();
  if (wasHidden) pop.classList.remove('hidden');
}

function startCloudTool(mode) {
  closePopovers();
  setTool(mode);
}

function toggleShapePopover() {
  const pop = document.getElementById('shapePopover');
  const wasHidden = pop.classList.contains('hidden');
  closePopovers();
  if (wasHidden) pop.classList.remove('hidden');
}

function toggleStickerPopover() {
  const pop = document.getElementById('stickerPopover');
  const wasHidden = pop.classList.contains('hidden');
  closePopovers();
  if (wasHidden) pop.classList.remove('hidden');
}

function toggleShapeFillMode() {
  STATE.shapeFilled = !STATE.shapeFilled;
  const btn = document.getElementById('btnToggleFillMode');
  btn.textContent = STATE.shapeFilled ? 'Fill: Solid' : 'Fill: Translucent';
}

/**
 * Left & Right Sidebars (Attendees + Takeaways / Deliverables)
 */
function renderAttendeesSidebar() {
  const list = document.getElementById('attendeesList');
  const count = document.getElementById('attendeeCount');
  if (count) count.textContent = `${ATTENDEES.length}`;
  if (!ATTENDEES.length) {
    list.innerHTML = `<p class="text-[11px] text-stone-500 italic px-1 py-2">No attendees yet. Add people below, then drag them onto the board.</p>`;
    return;
  }
  list.innerHTML = ATTENDEES.map(att => `
    <div
      draggable="true"
      ondragstart="onSidebarDragStart(event, 'attendee', '${att.id}')"
      class="group flex items-center gap-2.5 p-2 rounded-xl bg-stone-900/90 hover:bg-stone-800 border border-stone-800 hover:border-stone-600 cursor-grab active:cursor-grabbing transition"
    >
      <div class="w-8 h-8 rounded-full ${att.badgeColor} flex items-center justify-center text-xs font-bold text-white shrink-0 shadow">
        ${escapeHtml(att.initials)}
      </div>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-semibold text-stone-100 truncate">${escapeHtml(att.name)}</div>
        <div class="text-[10px] text-stone-400 truncate">${escapeHtml(att.role || att.email || 'Attendee')}</div>
      </div>
      <button onclick="removeAttendee('${att.id}')" class="hidden group-hover:block text-stone-500 hover:text-rose-300 text-xs px-1" title="Remove from list">✕</button>
      <span class="text-stone-500 group-hover:text-amber-300 text-xs">⋮⋮</span>
    </div>
  `).join('');
}

// "Name" or "Name <email>" or "Name, Role"
function addCustomAttendee() {
  const input = document.getElementById('newAttendeeInput');
  let raw = input.value.trim();
  if (!raw) return;
  let email = '';
  let role = 'Attendee';
  const emailMatch = raw.match(/<?([^\s<>]+@[^\s<>]+)>?/);
  if (emailMatch) { email = emailMatch[1]; raw = raw.replace(emailMatch[0], '').trim(); }
  if (raw.includes(',')) { const [n, ...r] = raw.split(','); raw = n.trim(); role = r.join(',').trim() || role; }
  const name = raw || email;
  const parts = name.split(/\s+/);
  const initials = ((parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
  ATTENDEES.push({
    id: 'att-' + Date.now(),
    name,
    initials,
    role,
    email,
    badgeColor: BADGE_COLORS[ATTENDEES.length % BADGE_COLORS.length]
  });
  input.value = '';
  renderAttendeesSidebar();
}

function removeAttendee(id) {
  ATTENDEES = ATTENDEES.filter(a => a.id !== id);
  renderAttendeesSidebar();
}

// "Tag: takeaway text" or just "takeaway text"
function addCustomTakeaway() {
  const input = document.getElementById('newTakeawayInput');
  const raw = input.value.trim();
  if (!raw) return;
  let tag = 'Note';
  let title = raw;
  const m = raw.match(/^([^:]{1,24}):\s*(.+)$/);
  if (m) { tag = m[1].trim(); title = m[2].trim(); }
  TAKEAWAYS.push({ id: 'tk-' + Date.now(), tag, title, onBoard: false });
  input.value = '';
  renderTakeawaysSidebar();
}

function removeTakeaway(id) {
  TAKEAWAYS = TAKEAWAYS.filter(t => t.id !== id);
  renderTakeawaysSidebar();
}

function renderTakeawaysSidebar() {
  const list = document.getElementById('takeawaysList');
  if (!TAKEAWAYS.length) {
    list.innerHTML = `<p class="text-[11px] text-stone-500 italic px-1 py-2">No takeaways yet. Type action items below (use "Tag: text" to label them), then drag them onto the board.</p>`;
    return;
  }
  list.innerHTML = TAKEAWAYS.map(tk => `
    <div
      draggable="true"
      ondragstart="onSidebarDragStart(event, 'takeaway', '${tk.id}')"
      class="p-2.5 rounded-xl bg-stone-900/90 hover:bg-stone-800 border ${tk.onBoard ? 'border-emerald-500/40' : 'border-stone-800 hover:border-amber-400/50'} cursor-grab active:cursor-grabbing transition group"
    >
      <div class="flex items-center justify-between gap-1 mb-1">
        <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">${escapeHtml(tk.tag)}</span>
        <span class="flex items-center gap-1.5">
          <span class="text-[10px] text-stone-500 group-hover:text-stone-300">${tk.onBoard ? 'On Board ✓' : 'Drag ↗'}</span>
          <button onclick="removeTakeaway('${tk.id}')" class="hidden group-hover:inline text-stone-500 hover:text-rose-300 text-[10px]" title="Remove from list">✕</button>
        </span>
      </div>
      <p class="text-xs text-stone-200 leading-snug">${escapeHtml(tk.title)}</p>
    </div>
  `).join('');
}

function onSidebarDragStart(e, kind, id) {
  e.dataTransfer.setData('text/plain', JSON.stringify({ kind, id }));
}

/**
 * Pan & Zoom Coordinate Helpers
 */
function updateWorldTransform() {
  world.style.transform = `translate(${STATE.pan.x}px, ${STATE.pan.y}px) scale(${STATE.zoom})`;
  document.getElementById('zoomLabel').textContent = `${Math.round(STATE.zoom * 100)}%`;
}

function screenToWorld(clientX, clientY) {
  const rect = viewport.getBoundingClientRect();
  return {
    x: (clientX - rect.left - STATE.pan.x) / STATE.zoom,
    y: (clientY - rect.top - STATE.pan.y) / STATE.zoom
  };
}

function getViewportWorldCenter() {
  const rect = viewport.getBoundingClientRect();
  return screenToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

function adjustZoom(delta) {
  const newZoom = Math.min(2.2, Math.max(0.45, STATE.zoom + delta));
  const rect = viewport.getBoundingClientRect();
  const cx = rect.width / 2;
  const cy = rect.height / 2;
  STATE.pan.x = cx - ((cx - STATE.pan.x) / STATE.zoom) * newZoom;
  STATE.pan.y = cy - ((cy - STATE.pan.y) / STATE.zoom) * newZoom;
  STATE.zoom = newZoom;
  updateWorldTransform();
}

function resetViewport() {
  STATE.pan = { x: -40, y: -30 };
  STATE.zoom = 1;
  updateWorldTransform();
}

/**
 * Board Elements Creation & Spawning (With Default Width & Height for 8-Point Resize)
 */
function createElementData(type, x, y, data = {}) {
  const defaultSizes = {
    attendee: { w: 195, h: 76 },
    deliverable: { w: 235, h: 108 },
    shape: { w: 168, h: 86 },
    cloud: { w: 205, h: 105 },
    'cloud-poly': { w: 210, h: 130 },
    sticker: { w: 84, h: 84 },
    note: { w: 220, h: 86 }
  };
  const size = defaultSizes[type] || { w: 165, h: 84 };
  return {
    id: 'el-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    type,
    x,
    y,
    w: data.w || size.w,
    h: data.h || size.h,
    data
  };
}

function spawnShape(shapeKind) {
  closePopovers();
  const center = getViewportWorldCenter();
  const isSquare = shapeKind === 'diamond' || shapeKind === 'star';
  const el = createElementData('shape', center.x - 80, center.y - 45, {
    shapeKind,
    color: STATE.activeColor,
    filled: STATE.shapeFilled,
    text: shapeKind === 'diamond' ? 'Approve?' : shapeKind === 'star' ? 'Milestone' : 'Workflow Step',
    w: isSquare ? 128 : 168,
    h: isSquare ? 128 : 84
  });
  STATE.elements.push(el);
  setSelection({ kind: 'element', id: el.id });
  STATE.undoStack.push({ type: 'add-element', elementId: el.id });
  setTool('select');
}

function spawnSticker(emoji, label) {
  closePopovers();
  const center = getViewportWorldCenter();
  const el = createElementData('sticker', center.x - 38, center.y - 38, { emoji, label });
  STATE.elements.push(el);
  setSelection({ kind: 'element', id: el.id });
  STATE.undoStack.push({ type: 'add-element', elementId: el.id });
  setTool('select');
}

function addTextNoteAtCenter(customPt = null) {
  const center = customPt || getViewportWorldCenter();
  const el = createElementData('note', center.x - 105, center.y - 45, {
    color: STATE.activeColor,
    text: 'Lecture / Workflow Note...'
  });
  STATE.elements.push(el);
  setSelection({ kind: 'element', id: el.id });
  STATE.undoStack.push({ type: 'add-element', elementId: el.id });
  setTool('select');
}

/**
 * Scalloped Cloud SVG Path Generator (Works for both Drag Box Clouds & Free-Click Polygon Clouds)
 */
function buildScallopedPathFromPoints(pts, puffStep = 28) {
  if (!pts || pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} `;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const puffs = Math.max(1, Math.round(segLen / puffStep));
    for (let k = 0; k < puffs; k++) {
      const t1 = k / puffs;
      const t2 = (k + 1) / puffs;
      const sx = p1.x + (p2.x - p1.x) * t1;
      const sy = p1.y + (p2.y - p1.y) * t1;
      const ex = p1.x + (p2.x - p1.x) * t2;
      const ey = p1.y + (p2.y - p1.y) * t2;
      const midX = (sx + ex) / 2;
      const midY = (sy + ey) / 2;
      const dx = ex - sx;
      const dy = ey - sy;
      const nx = dy * 0.42;
      const ny = -dx * 0.42;
      d += `Q ${(midX + nx).toFixed(1)} ${(midY + ny).toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)} `;
    }
  }
  return d + 'Z';
}

function ensureClockwise(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    sum += (p2.x - p1.x) * (p2.y + p1.y);
  }
  return sum > 0 ? [...pts].reverse() : pts;
}

/**
 * Render 8-Point Resize Handles for Selected Object
 */
function render8ResizeHandles(el) {
  if (!STATE.selection || STATE.selection.kind !== 'element' || STATE.selection.id !== el.id) return '';
  const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  return dirs.map(dir => `
    <div
      onmousedown="startElementResize(event, '${el.id}', '${dir}')"
      class="resize-handle rh-${dir}"
      title="Drag to resize (${dir.toUpperCase()})"
    ></div>
  `).join('');
}

function renderElements() {
  const isChalk = STATE.surfaceMode === 'chalkboard';
  elementsLayer.innerHTML = STATE.elements.map(el => {
    const isSelected = STATE.selection && STATE.selection.kind === 'element' && STATE.selection.id === el.id;
    const ringClass = isSelected ? 'ring-2 ring-amber-400/95 shadow-2xl' : '';
    const handlesHtml = render8ResizeHandles(el);

    if (el.type === 'attendee') {
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move rounded-2xl p-2.5 transition-shadow ${ringClass} ${isChalk ? 'bg-stone-900/90 border-2 border-sky-300/60 text-stone-100 shadow-xl' : 'bg-white border-2 border-sky-600/50 text-stone-900 shadow-md'}"
        >
          ${handlesHtml}
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-full ${el.data.badgeColor} flex items-center justify-center text-xs font-bold text-white shrink-0 shadow">
              ${el.data.initials}
            </div>
            <div class="min-w-0 flex-1">
              <div class="text-xs font-bold truncate">${el.data.name}</div>
              <div class="text-[10px] ${isChalk ? 'text-sky-300' : 'text-sky-700'} truncate">${el.data.role}</div>
            </div>
          </div>
          <div class="mt-1.5 pt-1 border-t ${isChalk ? 'border-white/10 text-stone-400' : 'border-stone-200 text-stone-500'} flex items-center justify-between text-[9px] font-mono">
            <span>● ATTENDEE</span>
            <span>Drop Task</span>
          </div>
        </div>
      `;
    }

    if (el.type === 'deliverable') {
      const assigned = el.data.assignedTo;
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; min-height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move rounded-2xl p-3 transition-shadow ${ringClass} ${isChalk ? 'bg-[#262318]/95 border-2 border-amber-300/75 text-amber-50 shadow-2xl' : 'bg-amber-50 border-2 border-amber-500/70 text-stone-900 shadow-lg'}"
        >
          ${handlesHtml}
          <div class="flex items-center justify-between gap-1 mb-1">
            <span class="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded ${isChalk ? 'bg-amber-400/20 text-amber-300' : 'bg-amber-200 text-amber-900'}">
              Deliverable
            </span>
            <button onclick="deleteElement(event, '${el.id}')" class="text-[10px] opacity-60 hover:opacity-100 px-1" title="Delete card">✕</button>
          </div>
          <div contenteditable="true" onmousedown="event.stopPropagation()" class="editable-area text-xs font-semibold leading-snug ${isChalk ? 'text-white' : 'text-stone-900'}">
            ${el.data.title}
          </div>
          ${assigned ? `
            <div class="mt-2 pt-1.5 border-t ${isChalk ? 'border-amber-300/20 text-emerald-300' : 'border-amber-300 text-emerald-800'} text-[10px] font-medium flex items-center justify-between">
              <span>👤 ${assigned.split(' ')[0]}</span>
              <span>📅 ${el.data.dueDate}</span>
            </div>
          ` : `
            <div class="mt-2 text-[10px] ${isChalk ? 'text-amber-300/80' : 'text-amber-700'} italic">
              ↳ Drag onto an Attendee to assign
            </div>
          `}
        </div>
      `;
    }

    if (el.type === 'shape') {
      const filled = el.data.filled;
      const color = el.data.color || '#fde047';
      const textContrast = filled ? '#111827' : (isChalk ? color : '#1e293b');
      const bgStyle = filled ? color : (isChalk ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.55)');
      const borderStyle = `3px solid ${color}`;

      if (el.data.shapeKind === 'diamond') {
        return `
          <div
            id="el-${el.id}"
            data-el-id="${el.id}"
            onmousedown="startElementDrag(event, '${el.id}')"
            style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
            class="pointer-events-auto board-item-hover absolute cursor-move flex items-center justify-center rounded-xl ${ringClass}"
          >
            ${handlesHtml}
            <div style="background:${bgStyle}; border:${borderStyle};" class="w-[72%] h-[72%] rotate-45 rounded-xl shadow-lg"></div>
            <div
              contenteditable="true"
              onmousedown="event.stopPropagation()"
              oninput="updateElementText('${el.id}', this.innerText)"
              style="color:${textContrast}; z-index: 25;"
              class="editable-area absolute text-center text-xs font-bold px-3 leading-tight ${isChalk ? 'chalk-text text-base' : 'notebook-text text-lg'}"
            >${el.data.text}</div>
          </div>
        `;
      }

      if (el.data.shapeKind === 'star') {
        return `
          <div
            id="el-${el.id}"
            data-el-id="${el.id}"
            onmousedown="startElementDrag(event, '${el.id}')"
            style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
            class="pointer-events-auto board-item-hover absolute cursor-move flex items-center justify-center rounded-xl ${ringClass}"
          >
            ${handlesHtml}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="w-full h-full drop-shadow-lg">
              <polygon
                points="50,4 63,36 97,38 71,60 79,93 50,75 21,93 29,60 3,38 37,36"
                fill="${filled ? color : 'rgba(255,255,255,0.08)'}"
                stroke="${color}"
                stroke-width="3.5"
                stroke-linejoin="round"
              />
            </svg>
            <div
              contenteditable="true"
              onmousedown="event.stopPropagation()"
              oninput="updateElementText('${el.id}', this.innerText)"
              style="color:${textContrast}; z-index: 25;"
              class="editable-area absolute text-center text-xs font-bold px-4 leading-tight ${isChalk ? 'chalk-text text-sm' : 'notebook-text text-base'}"
            >${el.data.text}</div>
          </div>
        `;
      }

      const radiusClass = el.data.shapeKind === 'circle' ? 'rounded-full' : 'rounded-2xl';
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px; background:${bgStyle}; border:${borderStyle};"
          class="pointer-events-auto board-item-hover absolute cursor-move ${radiusClass} p-3 flex items-center justify-center shadow-lg ${ringClass}"
        >
          ${handlesHtml}
          <div
            contenteditable="true"
            onmousedown="event.stopPropagation()"
            oninput="updateElementText('${el.id}', this.innerText)"
            style="color:${textContrast}; z-index: 25;"
            class="editable-area w-full text-center font-bold leading-snug ${isChalk ? 'chalk-text text-lg' : 'notebook-text text-xl'}"
          >${el.data.text}</div>
        </div>
      `;
    }

    // Box Scalloped Cloud (Stretchable with 8 Handles)
    if (el.type === 'cloud') {
      const stroke = el.data.color || (isChalk ? '#7dd3fc' : '#0284c7');
      const boxPts = [
        { x: 14, y: 14 },
        { x: el.w - 14, y: 14 },
        { x: el.w - 14, y: el.h - 14 },
        { x: 14, y: el.h - 14 }
      ];
      const pathD = buildScallopedPathFromPoints(boxPts, 28);
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move flex items-center justify-center rounded-2xl ${ringClass}"
        >
          ${handlesHtml}
          <svg viewBox="0 0 ${el.w} ${el.h}" class="w-full h-full overflow-visible drop-shadow">
            <path
              d="${pathD}"
              fill="${el.data.filled ? stroke : (isChalk ? 'rgba(125, 211, 252, 0.08)' : 'rgba(2, 132, 199, 0.08)')}"
              stroke="${stroke}"
              stroke-width="3"
              stroke-linejoin="round"
            />
          </svg>
          <div
            contenteditable="true"
            onmousedown="event.stopPropagation()"
            oninput="updateElementText('${el.id}', this.innerText)"
            style="color:${el.data.filled ? '#111827' : (isChalk ? stroke : '#0f172a')}; z-index: 25;"
            class="editable-area absolute px-6 text-center leading-tight ${isChalk ? 'chalk-text text-lg' : 'notebook-text text-xl font-semibold'}"
          >${el.data.text}</div>
        </div>
      `;
    }

    // Custom Free-Click Polygon Scalloped Cloud (Scales smoothly with 8 Handles)
    if (el.type === 'cloud-poly') {
      const stroke = el.data.color || (isChalk ? '#7dd3fc' : '#0284c7');
      const normPts = el.data.normPoints || [];
      const scaledPts = normPts.map(np => ({
        x: 12 + np.nx * Math.max(20, el.w - 24),
        y: 12 + np.ny * Math.max(20, el.h - 24)
      }));
      const pathD = buildScallopedPathFromPoints(scaledPts, 24);
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move flex items-center justify-center rounded-2xl ${ringClass}"
        >
          ${handlesHtml}
          <svg viewBox="0 0 ${el.w} ${el.h}" class="w-full h-full overflow-visible drop-shadow">
            <path
              d="${pathD}"
              fill="${el.data.filled ? stroke : (isChalk ? 'rgba(125, 211, 252, 0.09)' : 'rgba(2, 132, 199, 0.09)')}"
              stroke="${stroke}"
              stroke-width="3"
              stroke-linejoin="round"
            />
          </svg>
          <div
            contenteditable="true"
            onmousedown="event.stopPropagation()"
            oninput="updateElementText('${el.id}', this.innerText)"
            style="color:${el.data.filled ? '#111827' : (isChalk ? stroke : '#0f172a')}; z-index: 25;"
            class="editable-area absolute px-6 text-center leading-tight ${isChalk ? 'chalk-text text-lg' : 'notebook-text text-xl font-semibold'}"
          >${el.data.text}</div>
        </div>
      `;
    }

    if (el.type === 'sticker') {
      const emojiSize = Math.max(24, Math.min(el.w, el.h) * 0.62);
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move select-none flex flex-col items-center justify-center group ${ringClass} p-1 rounded-xl"
        >
          ${handlesHtml}
          <span style="font-size:${emojiSize}px; line-height:1;" class="drop-shadow-md transform group-hover:scale-105 transition">${el.data.emoji}</span>
          <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/65 text-white mt-1 truncate max-w-full">${el.data.label}</span>
        </div>
      `;
    }

    if (el.type === 'note') {
      const textColor = isChalk ? (el.data.color || '#f8fafc') : '#1e293b';
      return `
        <div
          id="el-${el.id}"
          data-el-id="${el.id}"
          onmousedown="startElementDrag(event, '${el.id}')"
          style="left:${el.x}px; top:${el.y}px; width:${el.w}px; height:${el.h}px;"
          class="pointer-events-auto board-item-hover absolute cursor-move p-2.5 rounded-xl border border-dashed flex items-center ${isChalk ? 'border-white/25 bg-white/[0.03]' : 'border-stone-400/60 bg-amber-100/50'} ${ringClass}"
        >
          ${handlesHtml}
          <div
            contenteditable="true"
            onmousedown="event.stopPropagation()"
            oninput="updateElementText('${el.id}', this.innerText)"
            style="color:${textColor};"
            class="editable-area w-full leading-snug ${isChalk ? 'chalk-text text-xl' : 'notebook-text text-2xl font-semibold'}"
          >${el.data.text}</div>
        </div>
      `;
    }

    return '';
  }).join('');
}

function updateElementText(id, newText) {
  const el = STATE.elements.find(item => item.id === id);
  if (el) el.data.text = newText;
}

function deleteElement(e, id) {
  if (e) e.stopPropagation();
  STATE.elements = STATE.elements.filter(el => el.id !== id);
  STATE.connectors = STATE.connectors.filter(c => c.fromId !== id && c.toId !== id);
  if (STATE.selection && STATE.selection.kind === 'element' && STATE.selection.id === id) {
    setSelection(null);
  } else {
    renderElements();
    renderConnectors();
  }
}

/**
 * 8-Point Resize Drag Logic
 */
let resizingState = null;

function startElementResize(e, id, dir) {
  e.stopPropagation();
  e.preventDefault();
  const el = STATE.elements.find(item => item.id === id);
  if (!el) return;
  const pt = screenToWorld(e.clientX, e.clientY);
  resizingState = {
    el,
    dir,
    startX: pt.x,
    startY: pt.y,
    origX: el.x,
    origY: el.y,
    origW: el.w || 160,
    origH: el.h || 80
  };
}

/**
 * Dragging Board Elements & Connecting Arrows
 */
let draggingEl = null;
let dragOffset = { x: 0, y: 0 };

function startElementDrag(e, id) {
  if (e.button === 2) return; // Allow right-click context menu without starting drag

  if (STATE.tool === 'arrow') {
    e.stopPropagation();
    const pt = screenToWorld(e.clientX, e.clientY);
    STATE.tempArrow = {
      fromId: id,
      startX: pt.x,
      startY: pt.y,
      currX: pt.x,
      currY: pt.y,
      samples: [{ x: pt.x, y: pt.y }]
    };
    return;
  }

  if (STATE.tool === 'eraser') {
    if (STATE.eraserMode !== 'stroke') {
      deleteElement(e, id);
    }
    return;
  }

  e.stopPropagation();
  setSelection({ kind: 'element', id });
  const el = STATE.elements.find(item => item.id === id);
  if (!el) return;

  const pt = screenToWorld(e.clientX, e.clientY);
  draggingEl = el;
  dragOffset = { x: pt.x - el.x, y: pt.y - el.y };
}

/**
 * Dual-Mode Arrows: Free-Floating Curved Arrows + Live Edge-Snapping Connectors
 */
let draggingBendConnectorId = null;
let draggingArrowEndpoint = null; // { connId, end: 'start' | 'end' }

function selectConnector(e, connId) {
  if (e.button === 2) return;
  e.stopPropagation();
  setSelection({ kind: 'connector', id: connId });
}

function startBendDrag(e, connId) {
  if (e.button === 2) return;
  e.stopPropagation();
  setSelection({ kind: 'connector', id: connId });
  draggingBendConnectorId = connId;
}

function startArrowEndpointDrag(e, connId, end) {
  if (e.button === 2) return;
  e.stopPropagation();
  setSelection({ kind: 'connector', id: connId });
  draggingArrowEndpoint = { connId, end };
}

function getElementCenter(el) {
  return {
    x: el.x + (el.w || 160) / 2,
    y: el.y + (el.h || 80) / 2
  };
}

function getBoxEdgeIntersection(el, targetPt) {
  const c = getElementCenter(el);
  const hw = (el.w || 160) / 2 + 4;
  const hh = (el.h || 80) / 2 + 4;
  const dx = targetPt.x - c.x;
  const dy = targetPt.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const scale = 1 / Math.max(Math.abs(dx) / hw, Math.abs(dy) / hh);
  return {
    x: c.x + dx * scale,
    y: c.y + dy * scale
  };
}

function getMarkerIdForColor(hex) {
  if (STATE.surfaceMode === 'notebook') return 'url(#arrow-ink-dark)';
  const map = {
    '#f8fafc': 'url(#arrow-chalk-white)',
    '#fde047': 'url(#arrow-chalk-yellow)',
    '#7dd3fc': 'url(#arrow-chalk-blue)',
    '#fda4af': 'url(#arrow-chalk-pink)',
    '#86efac': 'url(#arrow-chalk-green)',
    '#d8b4fe': 'url(#arrow-chalk-purple)'
  };
  return map[(hex || '').toLowerCase()] || 'url(#arrow-chalk-white)';
}

function getConnectorGeometry(conn) {
  const fromEl = conn.fromId ? STATE.elements.find(e => e.id === conn.fromId) : null;
  const toEl = conn.toId ? STATE.elements.find(e => e.id === conn.toId) : null;
  if ((conn.fromId && !fromEl) || (conn.toId && !toEl)) return null;

  const rawStart = fromEl ? getElementCenter(fromEl) : (conn.startPt || { x: 100, y: 100 });
  const rawEnd = toEl ? getElementCenter(toEl) : (conn.endPt || { x: 250, y: 150 });

  // Slide position along the arrow (0.15 = near tail, 0.5 = centered, 0.85 = near tip)
  const slideT = Math.min(0.85, Math.max(0.15, conn.slideT !== undefined ? conn.slideT : 0.5));
  const perpBend = conn.perpBend !== undefined ? conn.perpBend : 0;

  // Preliminary anchor point to intersect shape borders cleanly
  const preDx = rawEnd.x - rawStart.x;
  const preDy = rawEnd.y - rawStart.y;
  const preLen = Math.max(1, Math.hypot(preDx, preDy));
  const preUx = preDx / preLen;
  const preUy = preDy / preLen;
  const preNx = -preUy;
  const preNy = preUx;

  const targetApex = {
    x: rawStart.x + preDx * slideT + preNx * perpBend,
    y: rawStart.y + preDy * slideT + preNy * perpBend
  };

  const startPt = fromEl ? getBoxEdgeIntersection(fromEl, targetApex) : rawStart;
  const endPt = toEl ? getBoxEdgeIntersection(toEl, targetApex) : rawEnd;

  const dx = endPt.x - startPt.x;
  const dy = endPt.y - startPt.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // Exact point the user holds/slides on the curve at parameter t = slideT
  const nodePt = {
    x: startPt.x + dx * slideT + nx * perpBend,
    y: startPt.y + dy * slideT + ny * perpBend
  };

  // Solve quadratic Bezier control point so B(slideT) passes directly through nodePt!
  const denom = 2 * slideT * (1 - slideT);
  const oneMinusT2 = (1 - slideT) * (1 - slideT);
  const t2 = slideT * slideT;

  const ctrlX = (nodePt.x - oneMinusT2 * startPt.x - t2 * endPt.x) / denom;
  const ctrlY = (nodePt.y - oneMinusT2 * startPt.y - t2 * endPt.y) / denom;

  return { startPt, endPt, ctrlX, ctrlY, nodePt, slideT, perpBend };
}

function renderConnectors() {
  const isChalk = STATE.surfaceMode === 'chalkboard';
  connectorsGroup.innerHTML = STATE.connectors.map(conn => {
    const geom = getConnectorGeometry(conn);
    if (!geom) return '';
    const { startPt, endPt, ctrlX, ctrlY, nodePt } = geom;

    const isSelected = STATE.selection && STATE.selection.kind === 'connector' && STATE.selection.id === conn.id;
    const strokeColor = isSelected ? '#fbbf24' : (isChalk ? (conn.color || '#f8fafc') : '#1e293b');
    const marker = isSelected ? 'url(#arrow-chalk-yellow)' : getMarkerIdForColor(strokeColor);
    const pathD = `M ${startPt.x} ${startPt.y} Q ${ctrlX} ${ctrlY} ${endPt.x} ${endPt.y}`;

    // Endpoint anchors shown when selected so user can detach/re-attach either end
    const selectedControls = isSelected ? `
      <circle
        cx="${startPt.x}"
        cy="${startPt.y}"
        r="5.5"
        fill="#38bdf8"
        stroke="#0f172a"
        stroke-width="1.8"
        class="cursor-crosshair"
        onmousedown="startArrowEndpointDrag(event, '${conn.id}', 'start')"
      ><title>Drag tail to attach or move</title></circle>
      <circle
        cx="${endPt.x}"
        cy="${endPt.y}"
        r="5.5"
        fill="#4ade80"
        stroke="#0f172a"
        stroke-width="1.8"
        class="cursor-crosshair"
        onmousedown="startArrowEndpointDrag(event, '${conn.id}', 'end')"
      ><title>Drag tip to attach or move</title></circle>
    ` : '';

    return `
      <g class="pointer-events-auto" data-conn-id="${conn.id}">
        <path
          d="${pathD}"
          fill="none"
          stroke="transparent"
          stroke-width="18"
          stroke-linecap="round"
          class="connector-hit-path cursor-pointer"
          onmousedown="selectConnector(event, '${conn.id}')"
        />
        <path
          d="${pathD}"
          fill="none"
          stroke="${strokeColor}"
          stroke-width="${isSelected ? '2.8' : '1.9'}"
          stroke-linecap="round"
          marker-end="${marker}"
          class="connector-visible-path pointer-events-none"
        />
        <g class="arrow-node-group cursor-grab" onmousedown="startBendDrag(event, '${conn.id}')">
          <circle
            cx="${nodePt.x}"
            cy="${nodePt.y}"
            r="14"
            fill="transparent"
          >
            <title>Slide along arrow to sharpen/skew • Pull up/down to bend or straighten</title>
          </circle>
          <circle
            cx="${nodePt.x}"
            cy="${nodePt.y}"
            r="${isSelected ? '6.5' : '5.5'}"
            fill="${isSelected ? '#fbbf24' : (isChalk ? '#1b2a24' : '#faf6ed')}"
            stroke="${strokeColor}"
            stroke-width="2"
            class="arrow-node-visual pointer-events-none"
          />
        </g>
        ${selectedControls}
      </g>
    `;
  }).join('');
}

/**
 * Canvas Pointer, Dual Cloud, Freehand Stroke, Highlighter, & Eraser Interactions
 */
function setupCanvasInteractions() {
  // Wheel Zoom
  viewport.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const newZoom = Math.min(2.2, Math.max(0.45, STATE.zoom * factor));
    const rect = viewport.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    STATE.pan.x = mx - ((mx - STATE.pan.x) / STATE.zoom) * newZoom;
    STATE.pan.y = my - ((my - STATE.pan.y) / STATE.zoom) * newZoom;
    STATE.zoom = newZoom;
    updateWorldTransform();
  }, { passive: false });

  // Double-click completes Free-Click Polygon Cloud
  viewport.addEventListener('dblclick', (e) => {
    if (STATE.tool === 'cloud-poly' && STATE.polyCloudDraft && STATE.polyCloudDraft.points.length >= 3) {
      e.preventDefault();
      finalizePolyCloud();
    }
  });

  // Mouse Down on Viewport
  viewport.addEventListener('mousedown', (e) => {
    if (e.button === 2) return; // Handled by contextmenu listener

    if (e.target.closest('#floatingToolbar') || e.target.closest('#eraserPopover') || e.target.closest('#cloudPopover') || e.target.closest('#shapePopover') || e.target.closest('#stickerPopover') || e.target.closest('#contextMenu')) {
      return;
    }
    closePopovers();
    hideContextMenu();

    if (STATE.tool === 'pan' || STATE.isSpacePressed || e.button === 1) {
      STATE.isPanning = true;
      STATE.panStart = { x: e.clientX - STATE.pan.x, y: e.clientY - STATE.pan.y };
      viewport.style.cursor = 'grabbing';
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);

    // TOOL A: Free-Click Polygon Cloud
    if (STATE.tool === 'cloud-poly') {
      if (!STATE.polyCloudDraft) {
        STATE.polyCloudDraft = { points: [pt], cursorPt: pt, nearStart: false };
      } else {
        const first = STATE.polyCloudDraft.points[0];
        if (STATE.polyCloudDraft.points.length >= 3 && Math.hypot(pt.x - first.x, pt.y - first.y) < 26) {
          finalizePolyCloud();
          return;
        }
        STATE.polyCloudDraft.points.push(pt);
      }
      renderPolyCloudPreview();
      return;
    }

    // TOOL B: Drag Box Cloud
    if (STATE.tool === 'cloud-box') {
      STATE.boxCloudDraft = { startX: pt.x, startY: pt.y, currX: pt.x, currY: pt.y };
      return;
    }

    // TOOL C: Freehand & Connector Arrow
    if (STATE.tool === 'arrow') {
      const hitEl = findElementAtPoint(pt.x, pt.y);
      STATE.tempArrow = {
        fromId: hitEl ? hitEl.id : null,
        startX: pt.x,
        startY: pt.y,
        currX: pt.x,
        currY: pt.y,
        samples: [{ x: pt.x, y: pt.y }]
      };
      return;
    }

    // TOOL D: Eraser
    if (STATE.tool === 'eraser') {
      STATE.isEraserDragging = true;
      if (STATE.eraserMode === 'stroke') {
        deleteWholeStrokeAtPoint(pt);
      } else {
        const sizeMap = { fine: 8, medium: 22, broad: 46 };
        STATE.activeStroke = {
          id: 'str-' + Date.now(),
          surface: STATE.surfaceMode,
          tool: 'eraser',
          color: '#000000',
          width: sizeMap[STATE.eraserMode] || 22,
          points: [pt]
        };
        STATE.strokes.push(STATE.activeStroke);
        STATE.undoStack.push({ type: 'add-stroke', strokeId: STATE.activeStroke.id });
        redrawAllStrokes();
      }
      return;
    }

    // TOOL E: Chalk / Ink Pen / Chalk Underline / Notebook Highlighter
    if (['chalk', 'underline', 'highlighter'].includes(STATE.tool)) {
      const isHighlight = STATE.tool === 'highlighter';
      const isUnderline = STATE.tool === 'underline';
      STATE.activeStroke = {
        id: 'str-' + Date.now(),
        surface: STATE.surfaceMode,
        tool: STATE.tool,
        color: STATE.activeColor,
        width: isHighlight ? 24 : isUnderline ? 4.5 : (STATE.surfaceMode === 'chalkboard' ? 3.5 : 2.5),
        alpha: isHighlight ? 0.34 : 0.9,
        startPt: pt,
        points: [pt]
      };
      STATE.strokes.push(STATE.activeStroke);
      STATE.undoStack.push({ type: 'add-stroke', strokeId: STATE.activeStroke.id });
      redrawAllStrokes();
      return;
    }

    // TOOL F: Select Mode on Canvas Background -> Check if user clicked a Freehand Vector Stroke!
    if (STATE.tool === 'select' && (e.target === viewport || e.target === world || e.target === elementsLayer || e.target === connectorsSvg)) {
      const hitStroke = findStrokeNearPoint(pt, 12);
      if (hitStroke) {
        setSelection({ kind: 'stroke', id: hitStroke.id });
        STATE.draggingStroke = {
          stroke: hitStroke,
          lastPt: pt
        };
      } else {
        setSelection(null);
      }
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (STATE.isPanning) {
      STATE.pan.x = e.clientX - STATE.panStart.x;
      STATE.pan.y = e.clientY - STATE.panStart.y;
      updateWorldTransform();
      return;
    }

    const pt = screenToWorld(e.clientX, e.clientY);

    // Dragging a selected freehand vector stroke
    if (STATE.draggingStroke) {
      const dx = pt.x - STATE.draggingStroke.lastPt.x;
      const dy = pt.y - STATE.draggingStroke.lastPt.y;
      STATE.draggingStroke.stroke.points.forEach(p => {
        p.x += dx;
        p.y += dy;
      });
      STATE.draggingStroke.lastPt = pt;
      redrawAllStrokes();
      return;
    }

    // 8-Point Element Resizing
    if (resizingState) {
      const { el, dir, startX, startY, origX, origY, origW, origH } = resizingState;
      const dx = pt.x - startX;
      const dy = pt.y - startY;
      const minW = 54;
      const minH = 44;

      if (dir.includes('e')) el.w = Math.max(minW, origW + dx);
      if (dir.includes('s')) el.h = Math.max(minH, origH + dy);
      if (dir.includes('w')) {
        const nextW = Math.max(minW, origW - dx);
        el.x = origX + (origW - nextW);
        el.w = nextW;
      }
      if (dir.includes('n')) {
        const nextH = Math.max(minH, origH - dy);
        el.y = origY + (origH - nextH);
        el.h = nextH;
      }

      renderElements();
      renderConnectors();
      return;
    }

    // Dragging Board Elements
    if (draggingEl) {
      draggingEl.x = pt.x - dragOffset.x;
      draggingEl.y = pt.y - dragOffset.y;
      const dom = document.getElementById(`el-${draggingEl.id}`);
      if (dom) {
        dom.style.left = `${draggingEl.x}px`;
        dom.style.top = `${draggingEl.y}px`;
      }
      renderConnectors();
      if (draggingEl.type === 'deliverable') {
        highlightNearbyAttendee(draggingEl);
      }
      return;
    }

    // Slidable Centered Arrow Node:
    // Slide along the arrow axis (t = 0.15..0.85) to skew/sharpen the bend,
    // and pull perpendicular (up/down) to bend or snap straight when aligned!
    if (draggingBendConnectorId) {
      const conn = STATE.connectors.find(c => c.id === draggingBendConnectorId);
      if (conn) {
        const fromEl = conn.fromId ? STATE.elements.find(el => el.id === conn.fromId) : null;
        const toEl = conn.toId ? STATE.elements.find(el => el.id === conn.toId) : null;
        const fc = fromEl ? getElementCenter(fromEl) : conn.startPt;
        const tc = toEl ? getElementCenter(toEl) : conn.endPt;
        if (fc && tc) {
          const dx = tc.x - fc.x;
          const dy = tc.y - fc.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;

          const relX = pt.x - fc.x;
          const relY = pt.y - fc.y;

          // Projection along the arrow (slide up & down the arrow shaft)
          const along = relX * ux + relY * uy;
          let slideT = Math.min(0.85, Math.max(0.15, along / len));
          // Gentle magnetic center detent when near 50%
          if (Math.abs(slideT - 0.5) < 0.03) slideT = 0.5;

          // Perpendicular pull (bend up/down, with magnetic snap to straight line within 7px)
          let perpBend = relX * nx + relY * ny;
          if (Math.abs(perpBend) < 7) perpBend = 0;

          conn.slideT = slideT;
          conn.perpBend = perpBend;
          renderConnectors();
        }
      }
      return;
    }

    // Re-attaching or moving an Arrow Endpoint
    if (draggingArrowEndpoint) {
      const conn = STATE.connectors.find(c => c.id === draggingArrowEndpoint.connId);
      if (conn) {
        const hoverEl = findElementAtPoint(pt.x, pt.y);
        if (draggingArrowEndpoint.end === 'start') {
          conn.fromId = hoverEl ? hoverEl.id : null;
          conn.startPt = { x: pt.x, y: pt.y };
        } else {
          conn.toId = hoverEl ? hoverEl.id : null;
          conn.endPt = { x: pt.x, y: pt.y };
        }
        renderConnectors();
      }
      return;
    }

    // Free-Click Polygon Cloud Preview
    if (STATE.tool === 'cloud-poly' && STATE.polyCloudDraft) {
      STATE.polyCloudDraft.cursorPt = pt;
      const first = STATE.polyCloudDraft.points[0];
      STATE.polyCloudDraft.nearStart = STATE.polyCloudDraft.points.length >= 3 && Math.hypot(pt.x - first.x, pt.y - first.y) < 26;
      renderPolyCloudPreview();
      return;
    }

    // Drag Box Cloud Preview
    if (STATE.boxCloudDraft) {
      STATE.boxCloudDraft.currX = pt.x;
      STATE.boxCloudDraft.currY = pt.y;
      renderBoxCloudPreview();
      return;
    }

    // Whole-Stroke Eraser OR Select-Mode Hover Highlighting over Freehand Strokes
    if ((STATE.tool === 'eraser' && STATE.eraserMode === 'stroke') || (STATE.tool === 'select' && !draggingEl && !resizingState && !draggingBendConnectorId)) {
      if (STATE.tool === 'eraser' && STATE.isEraserDragging) {
        deleteWholeStrokeAtPoint(pt);
      } else {
        highlightStrokeUnderCursor(pt, STATE.tool === 'eraser' ? 'delete' : 'select');
      }
      if (STATE.tool === 'eraser') return;
    }

    // Active Freehand / Highlighter / Underline Stroke
    if (STATE.activeStroke) {
      let nextPt = pt;
      if (e.shiftKey && STATE.activeStroke.startPt) {
        const sp = STATE.activeStroke.startPt;
        const dx = Math.abs(pt.x - sp.x);
        const dy = Math.abs(pt.y - sp.y);
        if (dx >= dy) {
          nextPt = { x: pt.x, y: sp.y };
        } else {
          nextPt = { x: sp.x, y: pt.y };
        }
        STATE.activeStroke.points = [sp, nextPt];
      } else {
        STATE.activeStroke.points.push(nextPt);
      }
      redrawAllStrokes();
      return;
    }

    // Temp Arrow Preview
    if (STATE.tempArrow) {
      STATE.tempArrow.currX = pt.x;
      STATE.tempArrow.currY = pt.y;
      STATE.tempArrow.samples.push({ x: pt.x, y: pt.y });
      const d = STATE.tempArrow.samples.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      const snapEl = findElementAtPoint(pt.x, pt.y, STATE.tempArrow.fromId);
      const snapRing = snapEl
        ? `<rect x="${snapEl.x - 4}" y="${snapEl.y - 4}" width="${(snapEl.w || 160) + 8}" height="${(snapEl.h || 80) + 8}" rx="14" fill="none" stroke="#4ade80" stroke-width="2.5" stroke-dasharray="5 4" />`
        : '';
      tempConnectorGroup.innerHTML = `
        ${snapRing}
        <path d="${d}" fill="none" stroke="${STATE.activeColor}" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round" marker-end="${getMarkerIdForColor(STATE.activeColor)}" />
      `;
    }
  });

  window.addEventListener('mouseup', () => {
    if (STATE.isPanning) {
      STATE.isPanning = false;
      updateToolUI();
    }
    if (STATE.draggingStroke) {
      STATE.draggingStroke = null;
    }
    if (resizingState) {
      resizingState = null;
    }
    if (draggingEl) {
      const dropped = draggingEl;
      draggingEl = null;
      clearAttendeeHighlights();
      if (dropped.type === 'deliverable') {
        checkDeliverableProximityTrigger(dropped);
      }
    }
    if (draggingBendConnectorId) {
      draggingBendConnectorId = null;
    }
    if (draggingArrowEndpoint) {
      draggingArrowEndpoint = null;
    }
    if (STATE.isEraserDragging) {
      STATE.isEraserDragging = false;
    }
    if (STATE.activeStroke) {
      STATE.activeStroke = null;
    }
    if (STATE.boxCloudDraft) {
      finalizeBoxCloud(STATE.boxCloudDraft);
      STATE.boxCloudDraft = null;
      tempConnectorGroup.innerHTML = '';
    }
    if (STATE.tempArrow) {
      finalizeDualModeArrow(STATE.tempArrow);
      STATE.tempArrow = null;
      tempConnectorGroup.innerHTML = '';
    }
  });

  // Sidebar HTML5 Drag & Drop onto Board
  viewport.addEventListener('dragover', (e) => e.preventDefault());
  viewport.addEventListener('drop', (e) => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw);
      const pt = screenToWorld(e.clientX, e.clientY);

      if (payload.kind === 'attendee') {
        const att = ATTENDEES.find(a => a.id === payload.id);
        if (!att) return;
        const el = createElementData('attendee', pt.x - 95, pt.y - 35, { ...att, attendeeId: att.id });
        STATE.elements.push(el);
        setSelection({ kind: 'element', id: el.id });
        STATE.undoStack.push({ type: 'add-element', elementId: el.id });
        showToast(`${att.name} added to board`, 'info');
      } else if (payload.kind === 'takeaway') {
        const tk = TAKEAWAYS.find(t => t.id === payload.id);
        if (!tk) return;
        tk.onBoard = true;
        renderTakeawaysSidebar();
        const el = createElementData('deliverable', pt.x - 115, pt.y - 50, {
          takeawayId: tk.id,
          title: tk.title,
          assignedTo: null,
          dueDate: null
        });
        STATE.elements.push(el);
        setSelection({ kind: 'element', id: el.id });
        STATE.undoStack.push({ type: 'add-element', elementId: el.id });
        checkDeliverableProximityTrigger(el);
      }
    } catch (err) {
      console.error(err);
    }
  });
}

/**
 * Dual Cloud Drafting & Finalization Helpers
 */
function renderPolyCloudPreview() {
  if (!STATE.polyCloudDraft) return;
  const pts = [...STATE.polyCloudDraft.points, STATE.polyCloudDraft.cursorPt];
  const cwPts = ensureClockwise(pts);
  const d = buildScallopedPathFromPoints(cwPts, 24);
  const first = STATE.polyCloudDraft.points[0];
  const snapRing = STATE.polyCloudDraft.nearStart
    ? `<circle cx="${first.x}" cy="${first.y}" r="14" fill="rgba(74, 222, 128, 0.25)" stroke="#4ade80" stroke-width="2.5" />`
    : `<circle cx="${first.x}" cy="${first.y}" r="6" fill="#fbbf24" />`;

  tempConnectorGroup.innerHTML = `
    <path d="${d}" fill="rgba(125, 211, 252, 0.12)" stroke="${STATE.activeColor}" stroke-width="2.5" stroke-dasharray="6 4" />
    ${snapRing}
  `;
}

function finalizePolyCloud() {
  const rawPts = STATE.polyCloudDraft?.points || [];
  STATE.polyCloudDraft = null;
  tempConnectorGroup.innerHTML = '';
  if (rawPts.length < 3) return;

  const cwPts = ensureClockwise(rawPts);
  const minX = Math.min(...cwPts.map(p => p.x));
  const minY = Math.min(...cwPts.map(p => p.y));
  const maxX = Math.max(...cwPts.map(p => p.x));
  const maxY = Math.max(...cwPts.map(p => p.y));
  const w = Math.max(90, maxX - minX + 24);
  const h = Math.max(70, maxY - minY + 24);

  const normPoints = cwPts.map(p => ({
    nx: (p.x - minX) / Math.max(1, maxX - minX),
    ny: (p.y - minY) / Math.max(1, maxY - minY)
  }));

  const el = createElementData('cloud-poly', minX - 12, minY - 12, {
    w,
    h,
    normPoints,
    color: STATE.activeColor,
    filled: STATE.shapeFilled,
    text: 'Cloud Callout'
  });
  STATE.elements.push(el);
  setSelection({ kind: 'element', id: el.id });
  STATE.undoStack.push({ type: 'add-element', elementId: el.id });
  setTool('select');
  showToast('Scalloped polygon cloud created! Use 8 handles to resize.', 'info');
}

function renderBoxCloudPreview() {
  const b = STATE.boxCloudDraft;
  if (!b) return;
  const x = Math.min(b.startX, b.currX);
  const y = Math.min(b.startY, b.currY);
  const w = Math.max(40, Math.abs(b.currX - b.startX));
  const h = Math.max(40, Math.abs(b.currY - b.startY));
  const boxPts = [
    { x: x + 12, y: y + 12 },
    { x: x + w - 12, y: y + 12 },
    { x: x + w - 12, y: y + h - 12 },
    { x: x + 12, y: y + h - 12 }
  ];
  const d = buildScallopedPathFromPoints(boxPts, 28);
  tempConnectorGroup.innerHTML = `
    <path d="${d}" fill="rgba(125, 211, 252, 0.12)" stroke="${STATE.activeColor}" stroke-width="2.5" stroke-dasharray="6 4" />
  `;
}

function finalizeBoxCloud(b) {
  const x = Math.min(b.startX, b.currX);
  const y = Math.min(b.startY, b.currY);
  const w = Math.max(140, Math.abs(b.currX - b.startX));
  const h = Math.max(84, Math.abs(b.currY - b.startY));
  const el = createElementData('cloud', x, y, {
    w,
    h,
    color: STATE.activeColor,
    filled: STATE.shapeFilled,
    text: 'Key Takeaway'
  });
  STATE.elements.push(el);
  setSelection({ kind: 'element', id: el.id });
  STATE.undoStack.push({ type: 'add-element', elementId: el.id });
  setTool('select');
}

/**
 * Vector Freehand Canvas Renderer + Hover/Selection Glow + Whole-Stroke Object Eraser
 */
function redrawAllStrokes() {
  ctx.clearRect(0, 0, freehandCanvas.width, freehandCanvas.height);

  const visibleStrokes = STATE.strokes.filter(s => s.surface === STATE.surfaceMode);
  visibleStrokes.forEach(stroke => {
    if (!stroke.points || stroke.points.length === 0) return;
    const isSelected = STATE.selection && STATE.selection.kind === 'stroke' && STATE.selection.id === stroke.id;
    const isEraseHover = stroke.hoverMode === 'delete';
    const isSelectHover = stroke.hoverMode === 'select';

    ctx.save();

    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Draw ambient selection or hover halo behind the stroke
    if (isSelected || isSelectHover || isEraseHover) {
      ctx.save();
      ctx.strokeStyle = isEraseHover ? 'rgba(239, 68, 68, 0.55)' : (isSelected ? 'rgba(251, 191, 36, 0.6)' : 'rgba(56, 189, 248, 0.45)');
      ctx.lineWidth = (stroke.width || 4) + 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.restore();
    }

    // Translucent Highlighter (Stacking multiple passes naturally darkens!)
    if (stroke.tool === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = isEraseHover ? 0.65 : (stroke.alpha || 0.34);
      ctx.strokeStyle = isEraseHover ? '#ef4444' : stroke.color;
      ctx.lineWidth = stroke.width || 24;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Chalk Underline Accent
    if (stroke.tool === 'underline') {
      ctx.strokeStyle = isEraseHover ? '#ef4444' : stroke.color;
      ctx.lineWidth = stroke.width || 4.5;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.92;
      ctx.beginPath();
      stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.stroke();

      ctx.lineWidth = 1.8;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y + 6) : ctx.lineTo(p.x, p.y + 6));
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Standard Chalk Stick or Notebook Fountain Ink Pen
    ctx.strokeStyle = isEraseHover ? '#ef4444' : stroke.color;
    ctx.lineWidth = stroke.width || 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = stroke.surface === 'chalkboard' ? 0.88 : 0.95;
    ctx.beginPath();
    stroke.points.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
    ctx.stroke();

    ctx.restore();
  });
}

function distToSegment(p, v, w) {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.y - (v.y + t * (w.y - v.y)));
}

function findStrokeNearPoint(pt, pad = 12) {
  const visible = STATE.strokes.filter(s => s.surface === STATE.surfaceMode && s.tool !== 'eraser');
  for (let i = visible.length - 1; i >= 0; i--) {
    const s = visible[i];
    const threshold = Math.max(pad, (s.width || 4) / 2 + 8);
    if (s.points.length === 1) {
      if (Math.hypot(pt.x - s.points[0].x, pt.y - s.points[0].y) <= threshold) return s;
    }
    for (let j = 0; j < s.points.length - 1; j++) {
      if (distToSegment(pt, s.points[j], s.points[j + 1]) <= threshold) return s;
    }
  }
  return null;
}

function highlightStrokeUnderCursor(pt, mode = 'select') {
  let changed = false;
  const hit = findStrokeNearPoint(pt);
  STATE.strokes.forEach(s => {
    const nextMode = (hit && s.id === hit.id) ? mode : null;
    if (s.hoverMode !== nextMode) {
      s.hoverMode = nextMode;
      changed = true;
    }
  });
  if (STATE.tool === 'select') {
    viewport.style.cursor = hit ? 'pointer' : 'default';
  }
  if (changed) redrawAllStrokes();
}

function deleteWholeStrokeAtPoint(pt) {
  const hit = findStrokeNearPoint(pt);
  if (hit) {
    STATE.strokes = STATE.strokes.filter(s => s.id !== hit.id);
    STATE.undoStack.push({ type: 'restore-stroke', stroke: hit });
    if (STATE.selection && STATE.selection.kind === 'stroke' && STATE.selection.id === hit.id) {
      setSelection(null);
    } else {
      redrawAllStrokes();
    }
    showToast('⚡ Whole freehand stroke erased', 'info');
  }
}

/**
 * Global Undo (Ctrl+Z / Cmd+Z)
 */
function undoLastAction() {
  const action = STATE.undoStack.pop();
  if (!action) {
    showToast('Nothing left to undo', 'info');
    return;
  }
  if (action.type === 'add-stroke') {
    STATE.strokes = STATE.strokes.filter(s => s.id !== action.strokeId);
    redrawAllStrokes();
  } else if (action.type === 'restore-stroke') {
    STATE.strokes.push(action.stroke);
    redrawAllStrokes();
  } else if (action.type === 'add-element') {
    STATE.elements = STATE.elements.filter(el => el.id !== action.elementId);
    STATE.connectors = STATE.connectors.filter(c => c.fromId !== action.elementId && c.toId !== action.elementId);
    setSelection(null);
  } else if (action.type === 'restore-element') {
    STATE.elements.push(action.element);
    if (action.connectors) STATE.connectors.push(...action.connectors);
    renderElements();
    renderConnectors();
  } else if (action.type === 'add-connector') {
    STATE.connectors = STATE.connectors.filter(c => c.id !== action.connectorId);
    renderConnectors();
  } else if (action.type === 'restore-connector') {
    STATE.connectors.push(action.connector);
    renderConnectors();
  }
  showToast('Undid last action', 'info');
}

/**
 * Dual-Mode Arrow Finalizer:
 * - Draws a free-floating curved arrow anywhere on the board if start/end are in open space
 * - Automatically snaps start and/or end as a live connector if drawn on/near any item
 */
function finalizeDualModeArrow(temp) {
  const dragDist = Math.hypot(temp.currX - temp.startX, temp.currY - temp.startY);
  if (dragDist < 18) return;

  const fromEl = temp.fromId ? STATE.elements.find(e => e.id === temp.fromId) : findElementAtPoint(temp.startX, temp.startY);
  const toEl = findElementAtPoint(temp.currX, temp.currY, fromEl?.id);

  const startAnchor = fromEl ? getElementCenter(fromEl) : { x: temp.startX, y: temp.startY };
  const endAnchor = toEl ? getElementCenter(toEl) : { x: temp.currX, y: temp.currY };

  const midSample = temp.samples[Math.floor(temp.samples.length / 2)] || {
    x: (startAnchor.x + endAnchor.x) / 2,
    y: (startAnchor.y + endAnchor.y) / 2
  };

  const dx = endAnchor.x - startAnchor.x;
  const dy = endAnchor.y - startAnchor.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const midX = (startAnchor.x + endAnchor.x) / 2;
  const midY = (startAnchor.y + endAnchor.y) / 2;
  const perp = ((midSample.x - midX) * nx + (midSample.y - midY) * ny) * 1.6;

  const newConn = {
    id: 'conn-' + Date.now(),
    fromId: fromEl ? fromEl.id : null,
    toId: toEl ? toEl.id : null,
    startPt: { x: temp.startX, y: temp.startY },
    endPt: { x: temp.currX, y: temp.currY },
    color: STATE.activeColor,
    slideT: 0.5,
    perpBend: Math.abs(perp) < 8 ? 0 : perp
  };

  STATE.connectors.push(newConn);
  STATE.undoStack.push({ type: 'add-connector', connectorId: newConn.id });
  setSelection({ kind: 'connector', id: newConn.id });

  if (fromEl && toEl) {
    showToast('Connector snapped! Select arrow & drag diamond node forward/back to sharpen curve.', 'success');
  } else if (fromEl || toEl) {
    showToast('Arrow anchored! Drag center node to bend or diamond node to sharpen.', 'info');
  } else {
    showToast('Freehand arrow created! Drag center node to bend or diamond node to sharpen.', 'info');
  }
}

/**
 * Right-Click Context Menu System (Items, Arrows, Freehand Strokes & Empty Board)
 */
function hideContextMenu() {
  contextMenu.classList.add('hidden');
}

function setupContextMenuSystem() {
  viewport.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    closePopovers();

    const pt = screenToWorld(e.clientX, e.clientY);
    const itemDom = e.target.closest('[data-el-id]');
    const connDom = e.target.closest('[data-conn-id]');

    let targetKind = 'canvas';
    let targetId = null;

    if (itemDom) {
      targetKind = 'element';
      targetId = itemDom.dataset.elId;
      setSelection({ kind: 'element', id: targetId });
    } else if (connDom) {
      targetKind = 'connector';
      targetId = connDom.dataset.connId;
      setSelection({ kind: 'connector', id: targetId });
    } else {
      const hitStroke = findStrokeNearPoint(pt, 14);
      if (hitStroke) {
        targetKind = 'stroke';
        targetId = hitStroke.id;
        setSelection({ kind: 'stroke', id: targetId });
      } else {
        setSelection(null);
      }
    }

    renderContextMenuOptions(targetKind, targetId, pt);

    contextMenu.classList.remove('hidden');
    const menuW = 225;
    const menuH = contextMenu.offsetHeight || 190;
    const posX = Math.min(window.innerWidth - menuW - 12, e.clientX);
    const posY = Math.min(window.innerHeight - menuH - 12, e.clientY);
    contextMenu.style.left = `${Math.max(8, posX)}px`;
    contextMenu.style.top = `${Math.max(8, posY)}px`;
  });

  window.addEventListener('click', (e) => {
    if (!e.target.closest('#contextMenu')) {
      hideContextMenu();
    }
  });
}

function renderContextMenuOptions(kind, id, worldPt) {
  const header = document.getElementById('ctxHeader');
  const list = document.getElementById('ctxItemsContainer');

  if (kind === 'element') {
    const el = STATE.elements.find(item => item.id === id);
    const labelMap = {
      shape: 'Workflow Shape',
      cloud: 'Box Cloud Callout',
      'cloud-poly': 'Scalloped Cloud',
      sticker: 'Board Sticker',
      note: 'Handwritten Note',
      attendee: 'Meeting Attendee',
      deliverable: 'Deliverable Card'
    };
    header.textContent = labelMap[el?.type] || 'Board Object';

    const canToggleFill = el && ['shape', 'cloud', 'cloud-poly'].includes(el.type);
    list.innerHTML = `
      <button onclick="duplicateSelectedElement('${id}')" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>⧉ Duplicate</span>
        <span class="text-[10px] font-mono text-stone-400">⌘D</span>
      </button>
      ${canToggleFill ? `
        <button onclick="toggleElementFill('${id}')" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
          <span>◐ Toggle Solid / Translucent</span>
        </button>
      ` : ''}
      <button onclick="bringElementToFront('${id}')" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>↑ Bring to Front</span>
      </button>
      <button onclick="sendElementToBack('${id}')" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>↓ Send to Back</span>
      </button>
      <div class="my-1 border-t border-stone-800"></div>
      <button onclick="deleteSelectedEntity(); hideContextMenu();" class="px-3 py-2 hover:bg-rose-600/30 text-rose-300 font-semibold flex items-center justify-between text-left transition">
        <span>🗑 Delete Item</span>
        <span class="text-[10px] font-mono text-rose-400">Del / ⌘⌫</span>
      </button>
    `;
  } else if (kind === 'connector') {
    header.textContent = 'Arrow / Connector';
    list.innerHTML = `
      <button onclick="straightenConnector('${id}')" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>📏 Straighten Arrow Line</span>
      </button>
      <div class="my-1 border-t border-stone-800"></div>
      <button onclick="deleteSelectedEntity(); hideContextMenu();" class="px-3 py-2 hover:bg-rose-600/30 text-rose-300 font-semibold flex items-center justify-between text-left transition">
        <span>🗑 Delete Arrow</span>
        <span class="text-[10px] font-mono text-rose-400">Del / ⌘⌫</span>
      </button>
    `;
  } else if (kind === 'stroke') {
    header.textContent = 'Freehand Vector Stroke';
    list.innerHTML = `
      <button onclick="deleteSelectedEntity(); hideContextMenu();" class="px-3 py-2 hover:bg-rose-600/30 text-rose-300 font-semibold flex items-center justify-between text-left transition">
        <span>🗑 Delete Stroke</span>
        <span class="text-[10px] font-mono text-rose-400">Del / ⌘⌫</span>
      </button>
    `;
  } else {
    header.textContent = 'Board Canvas';
    list.innerHTML = `
      <button onclick="addTextNoteAtCenter({x:${worldPt.x}, y:${worldPt.y}}); hideContextMenu();" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>💬 Add Note Here</span>
      </button>
      <button onclick="resetViewport(); hideContextMenu();" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>🎯 Center Board View</span>
      </button>
      <button onclick="undoLastAction(); hideContextMenu();" class="px-3 py-2 hover:bg-white/10 flex items-center justify-between text-left transition">
        <span>↩ Undo Last Action</span>
        <span class="text-[10px] font-mono text-stone-400">⌘Z</span>
      </button>
    `;
  }
}

function duplicateSelectedElement(id) {
  hideContextMenu();
  const orig = STATE.elements.find(e => e.id === id);
  if (!orig) return;
  const copy = JSON.parse(JSON.stringify(orig));
  copy.id = 'el-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
  copy.x += 28;
  copy.y += 28;
  STATE.elements.push(copy);
  STATE.undoStack.push({ type: 'add-element', elementId: copy.id });
  setSelection({ kind: 'element', id: copy.id });
  showToast('Duplicated item', 'info');
}

function toggleElementFill(id) {
  hideContextMenu();
  const el = STATE.elements.find(e => e.id === id);
  if (!el) return;
  el.data.filled = !el.data.filled;
  renderElements();
}

function bringElementToFront(id) {
  hideContextMenu();
  const idx = STATE.elements.findIndex(e => e.id === id);
  if (idx === -1) return;
  const [item] = STATE.elements.splice(idx, 1);
  STATE.elements.push(item);
  renderElements();
}

function sendElementToBack(id) {
  hideContextMenu();
  const idx = STATE.elements.findIndex(e => e.id === id);
  if (idx === -1) return;
  const [item] = STATE.elements.splice(idx, 1);
  STATE.elements.unshift(item);
  renderElements();
}

function straightenConnector(id) {
  hideContextMenu();
  const conn = STATE.connectors.find(c => c.id === id);
  if (!conn) return;
  conn.slideT = 0.5;
  conn.perpBend = 0;
  renderConnectors();
}

function findElementAtPoint(x, y, excludeId = null) {
  for (let i = STATE.elements.length - 1; i >= 0; i--) {
    const el = STATE.elements[i];
    if (el.id === excludeId) continue;
    const w = el.w || 160;
    const h = el.h || 80;
    if (x >= el.x - 16 && x <= el.x + w + 16 && y >= el.y - 16 && y <= el.y + h + 16) {
      return el;
    }
  }
  return null;
}

/**
 * Proximity Alignment Trigger: Deliverable -> Attendee -> Follow-up Modal & Calendar Invite
 */
function highlightNearbyAttendee(deliverableEl) {
  clearAttendeeHighlights();
  const dCenter = getElementCenter(deliverableEl);
  STATE.elements.forEach(el => {
    if (el.type !== 'attendee') return;
    const aCenter = getElementCenter(el);
    const dist = Math.hypot(dCenter.x - aCenter.x, dCenter.y - aCenter.y);
    if (dist < 165) {
      const dom = document.getElementById(`el-${el.id}`);
      if (dom) dom.classList.add('ring-4', 'ring-emerald-400', 'scale-105');
    }
  });
}

function clearAttendeeHighlights() {
  STATE.elements.forEach(el => {
    if (el.type === 'attendee') {
      const dom = document.getElementById(`el-${el.id}`);
      if (dom) dom.classList.remove('ring-4', 'ring-emerald-400', 'scale-105');
    }
  });
}

function checkDeliverableProximityTrigger(deliverableEl) {
  const dCenter = getElementCenter(deliverableEl);
  let closestAttendee = null;
  let minDist = 165;

  STATE.elements.forEach(el => {
    if (el.type !== 'attendee') return;
    const aCenter = getElementCenter(el);
    const dist = Math.hypot(dCenter.x - aCenter.x, dCenter.y - aCenter.y);
    if (dist < minDist) {
      minDist = dist;
      closestAttendee = el;
    }
  });

  if (closestAttendee) {
    deliverableEl.x = closestAttendee.x + 12;
    deliverableEl.y = closestAttendee.y + (closestAttendee.h || 76) + 22;
    renderElements();

    const alreadyLinked = STATE.connectors.some(c => c.fromId === closestAttendee.id && c.toId === deliverableEl.id);
    if (!alreadyLinked) {
      STATE.connectors.push({
        id: 'conn-' + Date.now(),
        fromId: closestAttendee.id,
        toId: deliverableEl.id,
        color: '#86efac',
        bendOffset: { x: 0, y: 0 }
      });
      renderConnectors();
    }

    openAssignmentModal(deliverableEl, closestAttendee);
  }
}

function openAssignmentModal(deliverableEl, attendeeEl) {
  STATE.pendingAssignment = { deliverableEl, attendeeEl };
  document.getElementById('modalTaskTitle').textContent = deliverableEl.data.title;
  document.getElementById('modalAssigneeName').textContent = `${attendeeEl.data.name} (${attendeeEl.data.email})`;
  document.getElementById('modalFollowUpNotes').value = '';
  document.getElementById('assignmentModal').classList.remove('hidden');
}

function closeAssignmentModal() {
  document.getElementById('assignmentModal').classList.add('hidden');
  STATE.pendingAssignment = null;
}

function confirmDeliverableAssignment() {
  if (!STATE.pendingAssignment) return;
  const { deliverableEl, attendeeEl } = STATE.pendingAssignment;
  const dueDate = document.getElementById('modalDueDate').value || new Date().toISOString().split('T')[0];
  const priority = document.getElementById('modalPriority').value;
  const notes = document.getElementById('modalFollowUpNotes').value.trim();
  const makeIcs = document.getElementById('modalSendCalendar').checked;

  deliverableEl.data.assignedTo = attendeeEl.data.name;
  deliverableEl.data.dueDate = dueDate;
  deliverableEl.data.priority = priority;
  if (notes) deliverableEl.data.notes = notes;

  const task = {
    id: 'asg-' + Date.now(),
    title: deliverableEl.data.title,
    assignee: attendeeEl.data.name,
    email: attendeeEl.data.email || '',
    dueDate,
    priority,
    notes,
    calendarSent: makeIcs
  };
  STATE.assignedTasks.push(task);

  renderElements();
  updateAssignedLogSidebar();
  closeAssignmentModal();

  if (makeIcs) {
    downloadTaskIcs(task);
    showToast(`📅 Calendar invite (.ics) downloaded for ${attendeeEl.data.name}, due ${dueDate}`, 'success');
  } else {
    showToast(`Assigned to ${attendeeEl.data.name} (Due ${dueDate})`, 'info');
  }
}

// Builds a real all-day .ics event and downloads it so it can be opened in Outlook / Google Calendar and sent from there.
function downloadTaskIcs(task) {
  const esc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const day = task.dueDate.replace(/-/g, '');
  const next = new Date(task.dueDate + 'T00:00:00');
  next.setDate(next.getDate() + 1);
  const dayEnd = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const project = (window.Workspace && window.Workspace.activeName()) || 'ChalkFlow';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ChalkFlow//Workspace//EN', 'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${task.id}@chalkflow.local`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day}`,
    `DTEND;VALUE=DATE:${dayEnd}`,
    `SUMMARY:${esc(`Due: ${task.title}`)}`,
    `DESCRIPTION:${esc(`Project: ${project}\nAssigned to: ${task.assignee}\nPriority: ${task.priority}${task.notes ? `\nNotes: ${task.notes}` : ''}`)}`,
    ...(task.email ? [`ATTENDEE;CN=${esc(task.assignee)};ROLE=REQ-PARTICIPANT:mailto:${task.email}`] : []),
    'END:VEVENT', 'END:VCALENDAR'
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${task.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'task'}.ics`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function updateAssignedLogSidebar() {
  const badge = document.getElementById('assignedCountBadge');
  const list = document.getElementById('assignedLogList');
  badge.textContent = `${STATE.assignedTasks.length} Assigned`;

  if (STATE.assignedTasks.length === 0) {
    list.innerHTML = `<p class="italic text-stone-500">Drag a deliverable next to an attendee on the board to set a due date.</p>`;
    return;
  }

  list.innerHTML = STATE.assignedTasks.map(item => `
    <div class="p-2 rounded-lg bg-stone-900 border border-stone-800">
      <div class="flex items-center justify-between text-[10px]">
        <span class="font-bold text-emerald-300">✓ ${escapeHtml(item.assignee)}</span>
        <span class="text-amber-300 font-mono">${escapeHtml(item.dueDate)}</span>
      </div>
      <div class="text-stone-300 truncate mt-0.5">${escapeHtml(item.title)}</div>
      <div class="text-[9px] text-stone-500 mt-0.5 flex items-center justify-between">
        <span>${escapeHtml(item.priority || '')}${item.calendarSent ? ' • .ics created' : ''}</span>
        <button class="text-sky-400 hover:text-sky-300" onclick="redownloadIcs('${item.id}')">.ics ↓</button>
      </div>
    </div>
  `).join('');
}

function redownloadIcs(id) {
  const task = STATE.assignedTasks.find(t => t.id === id);
  if (task) downloadTaskIcs(task);
}

/**
 * Toast Notifications
 */
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  const colors = type === 'success'
    ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-100'
    : 'bg-stone-900/95 border-amber-500/50 text-amber-100';
  toast.className = `px-3.5 py-2.5 rounded-xl border ${colors} shadow-2xl text-xs font-medium backdrop-blur-md transition-all duration-300 transform translate-y-0 opacity-100`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('opacity-0', '-translate-y-2');
    setTimeout(() => toast.remove(), 300);
  }, 3600);
}

/**
 * Keyboard Shortcuts
 */
function setupKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoLastAction();
      return;
    }
    if (document.activeElement && document.activeElement.isContentEditable) return;
    if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;

    // Delete / Backspace / Cmd+Backspace / Ctrl+Backspace deletes ANY selected item, arrow, or freehand stroke
    if ((e.key === 'Delete' || e.key === 'Backspace') && STATE.selection) {
      e.preventDefault();
      deleteSelectedEntity();
      return;
    }

    // Cmd+D / Ctrl+D duplicates selected board item
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && STATE.selection && STATE.selection.kind === 'element') {
      e.preventDefault();
      duplicateSelectedElement(STATE.selection.id);
      return;
    }

    if (e.code === 'Space' && !STATE.isSpacePressed) {
      STATE.isSpacePressed = true;
      viewport.style.cursor = 'grab';
    } else if (e.key === 'Escape') {
      STATE.polyCloudDraft = null;
      STATE.boxCloudDraft = null;
      tempConnectorGroup.innerHTML = '';
      closePopovers();
      hideContextMenu();
      setSelection(null);
    } else if (e.key.toLowerCase() === 'v') {
      setTool('select');
    } else if (e.key.toLowerCase() === 'h') {
      setTool('pan');
    } else if (e.key.toLowerCase() === 'p') {
      setTool('chalk');
    } else if (e.key.toLowerCase() === 'a') {
      setTool('arrow');
    } else if (e.key.toLowerCase() === 'e') {
      setTool('eraser');
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      STATE.isSpacePressed = false;
      updateToolUI();
    }
  });
}

/**
 * Seed Rich Multi-Workflow & Feature Guide Chalkboard Demo
 * Showcases: (A) Solo/Team Project Planning Workflow, (B) Feature Capabilities Legend,
 * and (C) Optional Live Meeting Roster & Deliverable Assignment

/**
 * Project persistence API used by workspace.js
 */
function emptyBoard() {
  return {
    version: 1,
    surfaceMode: 'chalkboard',
    pan: { x: -40, y: -30 },
    zoom: 1,
    meetingPanels: false,
    strokes: [],
    elements: [],
    connectors: [],
    assignedTasks: [],
    attendees: [],
    takeaways: []
  };
}

const ChalkBoard = {
  empty: emptyBoard,

  serialize() {
    return {
      version: 1,
      surfaceMode: STATE.surfaceMode,
      pan: { ...STATE.pan },
      zoom: STATE.zoom,
      meetingPanels: STATE.meetingPanels,
      strokes: STATE.strokes.map(s => ({ ...s, hoverMode: undefined })),
      elements: STATE.elements,
      connectors: STATE.connectors,
      assignedTasks: STATE.assignedTasks,
      attendees: ATTENDEES,
      takeaways: TAKEAWAYS
    };
  },

  load(board) {
    const b = { ...emptyBoard(), ...JSON.parse(JSON.stringify(board || {})) };
    STATE.strokes = b.strokes;
    STATE.elements = b.elements;
    STATE.connectors = b.connectors;
    STATE.assignedTasks = b.assignedTasks;
    STATE.pan = b.pan;
    STATE.zoom = b.zoom;
    STATE.undoStack = [];
    STATE.selection = null;
    STATE.activeStroke = null;
    STATE.tempArrow = null;
    STATE.polyCloudDraft = null;
    STATE.boxCloudDraft = null;
    STATE.pendingAssignment = null;
    ATTENDEES = b.attendees;
    TAKEAWAYS = b.takeaways;

    tempConnectorGroup.innerHTML = '';
    closePopovers();
    hideContextMenu();
    document.getElementById('assignmentModal').classList.add('hidden');
    setSelection(null);
    renderAttendeesSidebar();
    renderTakeawaysSidebar();
    updateAssignedLogSidebar();
    setMeetingPanels(b.meetingPanels);
    updateWorldTransform();
    switchSurfaceMode(b.surfaceMode === 'notebook' ? 'notebook' : 'chalkboard');
    setTool('select');
  },

  stats(board) {
    const b = board || this.serialize();
    return { items: (b.elements || []).length, arrows: (b.connectors || []).length, strokes: (b.strokes || []).length };
  }
};
window.ChalkBoard = ChalkBoard;
