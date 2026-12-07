/**
 * Project templates. Each template builds a board (see ChalkBoard.serialize() for the shape).
 * `example: true` templates are also listed under "Examples" in the Projects drawer so they can be
 * opened for reference without touching your own projects.
 */

// The original hackathon product-pitch board (prototype v5.1), kept as a reference example.
function buildProductPitchBoard() {
  const attendees = [
    { id: 'att-1', name: 'Sarah Jenkins', initials: 'SJ', role: 'Product Lead', email: 'sarah.j@company.io', badgeColor: 'bg-rose-600' },
    { id: 'att-2', name: 'Marcus Vance', initials: 'MV', role: 'Principal Architect', email: 'm.vance@company.io', badgeColor: 'bg-sky-600' },
    { id: 'att-3', name: 'Elena Rostova', initials: 'ER', role: 'Design Director', email: 'elena.r@company.io', badgeColor: 'bg-emerald-600' },
    { id: 'att-4', name: 'David Kim', initials: 'DK', role: 'Frontend Lead', email: 'david.k@company.io', badgeColor: 'bg-purple-600' },
    { id: 'att-5', name: 'Priya Nair', initials: 'PN', role: 'Security & Ops', email: 'priya.n@company.io', badgeColor: 'bg-amber-600' }
  ];

  const takeaways = [
    { id: 'tk-1', tag: 'API Sync', title: 'Finalize OAuth2 token refresh spec before Friday freeze', onBoard: false },
    { id: 'tk-2', tag: 'UX Review', title: 'Deliver high-contrast chalkboard & ruled paper prototypes', onBoard: false },
    { id: 'tk-3', tag: 'Calendar Hook', title: 'Wire .ics email calendar invite webhook on task assignment', onBoard: false },
    { id: 'tk-4', tag: 'QA Audit', title: 'Benchmark infinite canvas touch gestures on iPad & Safari', onBoard: false }
  ];

  // 1. Main Chalkboard Title & Feature Overview Banner
  const headerNote = createElementData('note', 75, 52, {
    color: '#fde047',
    text: 'CHALKFLOW STUDIO — Unlimited Chalkboard for Solo Planning, Team Workflows & Live Meetings'
  });
  headerNote.w = 640;
  headerNote.h = 52;

  // 2. WORKFLOW EXAMPLE A: Solo / Group Product Launch Workflow (Top Row)
  const wf1Label = createElementData('note', 75, 118, {
    color: '#86efac',
    text: 'WORKFLOW 1 • Team Architecture & Launch Flow (Click any arrow node to bend or sharpen curve)'
  });
  wf1Label.w = 590;
  wf1Label.h = 42;

  const step1 = createElementData('shape', 85, 172, {
    shapeKind: 'rect',
    color: '#7dd3fc',
    filled: true,
    text: '1. Brainstorm & Scope',
    w: 165,
    h: 72
  });

  const decision = createElementData('shape', 305, 152, {
    shapeKind: 'diamond',
    color: '#fde047',
    filled: false,
    text: 'Design Approved?',
    w: 118,
    h: 118
  });

  const step2 = createElementData('shape', 495, 138, {
    shapeKind: 'rect',
    color: '#86efac',
    filled: true,
    text: '2A. Build Sprint & QA',
    w: 168,
    h: 66
  });

  const step2Alt = createElementData('shape', 495, 224, {
    shapeKind: 'cloud',
    color: '#fda4af',
    filled: false,
    text: '2B. Iterate Wireframes',
    w: 175,
    h: 74
  });

  const milestoneStar = createElementData('shape', 715, 148, {
    shapeKind: 'star',
    color: '#fde047',
    filled: true,
    text: 'v1 Launch',
    w: 116,
    h: 116
  });

  // 3. WORKFLOW EXAMPLE B: Solo Daily / Sprint Planner (Bottom Left)
  const wf2Label = createElementData('note', 75, 326, {
    color: '#d8b4fe',
    text: 'WORKFLOW 2 • Solo Idea Mapping & Branching (Solid shapes keep text on top)'
  });
  wf2Label.w = 450;
  wf2Label.h = 42;

  const soloStart = createElementData('shape', 85, 382, {
    shapeKind: 'circle',
    color: '#d8b4fe',
    filled: true,
    text: 'Core Concept',
    w: 126,
    h: 82
  });

  const soloBranchA = createElementData('shape', 265, 378, {
    shapeKind: 'rect',
    color: '#f8fafc',
    filled: false,
    text: 'Research & Notes (Switch to Personal Notebook ↗)',
    w: 215,
    h: 86
  });

  // 4. FEATURE GUIDE & MEETING SYNC ZONE (Bottom Right)
  const guideCloud = createElementData('cloud', 525, 324, {
    color: '#7dd3fc',
    filled: false,
    text: 'TOOLS GUIDE: 8-point resize handles • 4-mode eraser + Undo • Right-click or ⌘⌫ to delete',
    w: 315,
    h: 96
  });

  const sarahEl = createElementData('attendee', 530, 438, {
    ...attendees[0],
    attendeeId: attendees[0].id
  });

  const sampleTask = createElementData('deliverable', 745, 432, {
    takeawayId: 'tk-demo',
    title: 'Drag near Sarah to auto-assign & send .ics invite',
    assignedTo: null,
    dueDate: null,
    w: 220,
    h: 96
  });

  const elements = [
    headerNote,
    wf1Label, step1, decision, step2, step2Alt, milestoneStar,
    wf2Label, soloStart, soloBranchA,
    guideCloud, sarahEl, sampleTask
  ];

  const connectors = [
    { id: 'c-1', fromId: step1.id, toId: decision.id, color: '#f8fafc', slideT: 0.5, perpBend: 0 },
    { id: 'c-2', fromId: decision.id, toId: step2.id, color: '#86efac', slideT: 0.5, perpBend: -22 },
    { id: 'c-3', fromId: decision.id, toId: step2Alt.id, color: '#fda4af', slideT: 0.5, perpBend: 24 },
    { id: 'c-4', fromId: step2.id, toId: milestoneStar.id, color: '#fde047', slideT: 0.5, perpBend: -10 },
    { id: 'c-5', fromId: soloStart.id, toId: soloBranchA.id, color: '#d8b4fe', slideT: 0.5, perpBend: -14 }
  ];

  return {
    ...ChalkBoard.empty(),
    meetingPanels: true,
    elements,
    connectors,
    attendees,
    takeaways
  };
}

const Templates = {
  list: [
    {
      id: 'blank',
      name: 'Blank',
      description: 'An empty chalkboard. Meeting panels off.',
      color: '#86efac',
      build: () => ChalkBoard.empty()
    },
    {
      id: 'product-pitch',
      name: 'Product Pitch',
      description: 'The original hackathon pitch board: launch workflow, idea map, tools guide and a sample meeting roster.',
      color: '#fde047',
      example: true,
      build: buildProductPitchBoard
    }
  ],

  get(id) {
    return this.list.find(t => t.id === id) || this.list[0];
  },

  examples() {
    return this.list.filter(t => t.example);
  }
};
window.Templates = Templates;
