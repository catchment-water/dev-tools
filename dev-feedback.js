// ── Catchment · Dev feedback overlay ─────────────────────────────────────
// Unified top-right panel for prototyping feedback. Three annotation modes:
//   ▢ rect     — click-drag a rectangle
//   ✎ pen      — freehand SVG path
//   ⊙ pick     — hover-highlight a DOM element, click to attach
// Each annotation gets a note card (textarea + severity). "Send to Claude"
// copies a structured markdown block to clipboard.
//
// Activates only when URL has ?dev=1 or ?tweaks=1. Zero DOM otherwise.
// On /map/?palette=X&cws=LN, the panel also exposes variant-switcher dropdowns.
//
// Storage: localStorage['catchment-tweaks-v2'] keyed by pathname.

(function devBoot() {
  const params = new URLSearchParams(location.search);
  if (!(params.has('dev') || params.has('tweaks'))) return;

  const V1 = 'catchment-tweaks-v1';
  const V2 = 'catchment-tweaks-v2';
  const pageKey = location.pathname;

  // ── Storage migration v1 → v2 (add type field; don't clobber existing v2)
  try {
    const v1raw = localStorage.getItem(V1);
    if (v1raw) {
      const v1 = JSON.parse(v1raw);
      const v2 = JSON.parse(localStorage.getItem(V2) || '{}');
      for (const [k, arr] of Object.entries(v1)) {
        if (!v2[k]) v2[k] = arr.map(t => ({ ...t, type: 'rect' }));
      }
      localStorage.setItem(V2, JSON.stringify(v2));
    }
  } catch (_) {}

  function load()  { try { return JSON.parse(localStorage.getItem(V2) || '{}'); } catch (_) { return {}; } }
  function save(s) { localStorage.setItem(V2, JSON.stringify(s)); }
  const store = load();
  const items = store[pageKey] || (store[pageKey] = []);
  const persist = () => { store[pageKey] = items; save(store); updateCounts(); };

  // ── Styles ─────────────────────────────────────────────────────
  const css = document.createElement('style');
  css.textContent = `
    .tw-pill { position: fixed; top: 14px; right: 14px; z-index: 999999;
      background: rgba(12,18,36,0.97); border: 1px solid #1f2a44;
      border-radius: 10px; padding: 6px; display: flex; align-items: center; gap: 4px;
      font: 12px/1 -apple-system, 'SF Pro Text', Inter, sans-serif;
      color: #e5e7eb; box-shadow: 0 10px 28px rgba(0,0,0,0.4);
      backdrop-filter: blur(10px); cursor: default; user-select: none; }
    .tw-pill .tw-brand { display: flex; align-items: center; gap: 6px; padding: 4px 10px;
      font-weight: 600; font-size: 11px; letter-spacing: 0.04em; color: #cbd5e1; }
    .tw-pill .tw-brand::before { content: ''; width: 6px; height: 6px; border-radius: 50%;
      background: #10b981; box-shadow: 0 0 8px rgba(16,185,129,0.6); }
    .tw-pill .tw-sep { width: 1px; height: 18px; background: #1f2a44; margin: 0 2px; }
    .tw-pill .tw-tool { display: inline-flex; align-items: center; justify-content: center;
      width: 34px; height: 30px; border-radius: 7px; background: transparent;
      border: 0; color: #cbd5e1; cursor: pointer; font-size: 14px; transition: all 0.1s; }
    .tw-pill .tw-tool:hover { background: #1e293b; color: #fff; }
    .tw-pill .tw-tool.on { background: #3b82f6; color: #fff; box-shadow: 0 2px 6px rgba(59,130,246,0.4); }
    .tw-pill .tw-count { background: #1f2a44; color: #cbd5e1; padding: 4px 10px;
      border-radius: 999px; font-size: 11px; font-variant-numeric: tabular-nums;
      font-weight: 600; min-width: 22px; text-align: center; }
    .tw-pill .tw-more { background: transparent; border: 0; color: #cbd5e1; padding: 4px 8px;
      border-radius: 6px; cursor: pointer; font-size: 12px; }
    .tw-pill .tw-more:hover { background: #1e293b; color: #fff; }

    .tw-drawer { position: fixed; top: 56px; right: 14px; z-index: 999999;
      width: 340px; max-height: 75vh; overflow-y: auto;
      background: rgba(12,18,36,0.98); border: 1px solid #1f2a44;
      border-radius: 10px; color: #e5e7eb;
      font: 12px/1.45 -apple-system, 'SF Pro Text', Inter, sans-serif;
      box-shadow: 0 14px 32px rgba(0,0,0,0.5); backdrop-filter: blur(10px);
      display: none; }
    .tw-drawer.open { display: block; }
    .tw-drawer section { padding: 12px 14px; border-bottom: 1px solid #1f2a44; }
    .tw-drawer section:last-child { border-bottom: 0; }
    .tw-drawer h3 { margin: 0 0 8px; font-size: 10px; font-weight: 600;
      letter-spacing: 0.12em; text-transform: uppercase; color: #94a3b8;
      display: flex; justify-content: space-between; align-items: center; }
    .tw-drawer label { color: #94a3b8; font-size: 11px; }
    .tw-drawer select { background: #0f172a; border: 1px solid #1f2a44; color: #e5e7eb;
      font: inherit; padding: 4px 8px; border-radius: 5px; cursor: pointer; font-size: 11px; }
    .tw-drawer select:hover { border-color: #3b82f6; }
    .tw-vrow { display: flex; align-items: center; gap: 10px; font-size: 11px; }
    .tw-vrow + .tw-vrow { margin-top: 6px; }
    .tw-vrow label { width: 60px; }
    .tw-sendall { background: #f97316; border: 1px solid #f97316; color: #fff;
      font: 600 11px inherit; padding: 4px 10px; border-radius: 5px; cursor: pointer; }
    .tw-sendall:hover { background: #ea580c; border-color: #ea580c; }
    .tw-sendall:disabled { opacity: 0.4; cursor: not-allowed; }

    .tw-list { display: flex; flex-direction: column; gap: 4px; }
    .tw-list .tw-empty { color: #64748b; text-align: center; padding: 14px 0; font-size: 11px; }
    .tw-item { display: flex; align-items: flex-start; gap: 8px; padding: 8px 10px;
      background: #0f172a; border: 1px solid transparent; border-radius: 6px;
      cursor: pointer; transition: all 0.1s; }
    .tw-item:hover { border-color: #3b82f6; }
    .tw-item.active { border-color: #60a5fa; background: #111f3d; }
    .tw-item .tw-n { background: #fbbf24; color: #111827; font-weight: 700; font-size: 10px;
      width: 18px; height: 18px; border-radius: 50%; display: flex; align-items: center;
      justify-content: center; flex-shrink: 0; margin-top: 1px; }
    .tw-item.t-pen  .tw-n { background: #a78bfa; color: #111827; }
    .tw-item.t-element .tw-n { background: #10b981; color: #fff; }
    .tw-item .tw-body { flex: 1; min-width: 0; }
    .tw-item .tw-tag { font-size: 10px; color: #64748b; font-family: 'SF Mono', monospace;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tw-item .tw-text { color: #e5e7eb; margin-top: 2px; font-size: 11.5px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tw-item .tw-text.empty { color: #64748b; font-style: italic; }
    .tw-item .tw-del { background: transparent; border: 0; color: #64748b; cursor: pointer;
      font-size: 14px; padding: 0 4px; opacity: 0; transition: opacity 0.1s; }
    .tw-item:hover .tw-del { opacity: 1; }
    .tw-item .tw-del:hover { color: #f87171; }

    /* SVG annotation layer (full document) */
    .tw-svg { position: absolute; top: 0; left: 0; pointer-events: none;
      z-index: 999980; overflow: visible; }
    .tw-svg .tw-rect-shape { fill: rgba(251,191,36,0.1); stroke: #fbbf24; stroke-width: 2;
      pointer-events: auto; cursor: pointer; }
    .tw-svg .tw-rect-shape.active { fill: rgba(96,165,250,0.12); stroke: #60a5fa; }
    .tw-svg .tw-pen-shape { fill: none; stroke: #a78bfa; stroke-width: 3; stroke-linecap: round;
      stroke-linejoin: round; pointer-events: auto; cursor: pointer; }
    .tw-svg .tw-pen-shape.active { stroke: #60a5fa; stroke-width: 4; }
    .tw-svg .tw-elem-shape { fill: rgba(16,185,129,0.08); stroke: #10b981; stroke-width: 2;
      stroke-dasharray: 4 3; pointer-events: auto; cursor: pointer; }
    .tw-svg .tw-elem-shape.active { fill: rgba(96,165,250,0.12); stroke: #60a5fa; stroke-dasharray: 0; }
    .tw-svg .tw-badge { font: 700 10px -apple-system, 'SF Pro Text', Inter, sans-serif;
      pointer-events: none; }

    /* capture layer during active drawing */
    .tw-capture { position: fixed; inset: 0; z-index: 999990;
      background: rgba(8,12,28,0.12); }
    .tw-capture.rect { cursor: crosshair; }
    .tw-capture.pen  { cursor: crosshair; }

    /* element picker hover highlight */
    .tw-hover { position: fixed; z-index: 999992; pointer-events: none;
      border: 2px solid #10b981; background: rgba(16,185,129,0.08);
      box-shadow: 0 0 0 9999px rgba(0,0,0,0.08); border-radius: 2px;
      transition: all 0.04s ease-out; }
    .tw-hover-label { position: fixed; z-index: 999993; pointer-events: none;
      background: #10b981; color: #fff; padding: 3px 8px; border-radius: 4px;
      font: 600 11px 'SF Mono', ui-monospace, monospace;
      box-shadow: 0 4px 10px rgba(0,0,0,0.3); max-width: 320px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* note card (comment popover) */
    .tw-pop { position: absolute; z-index: 999995; width: 320px;
      background: #fff; color: #111827; border-radius: 10px;
      box-shadow: 0 16px 40px rgba(0,0,0,0.35); padding: 12px 14px 10px;
      font: 13px/1.45 -apple-system, 'SF Pro Text', Inter, sans-serif; }
    .tw-pop .tw-hd { display: flex; justify-content: space-between; align-items: center;
      margin-bottom: 8px; }
    .tw-pop .tw-hd .tw-pop-n { display: inline-flex; align-items: center; gap: 6px;
      font-weight: 600; font-size: 12px; }
    .tw-pop .tw-hd .tw-pop-n i { width: 16px; height: 16px; border-radius: 50%;
      display: inline-block; background: #fbbf24; }
    .tw-pop.t-pen     .tw-hd .tw-pop-n i { background: #a78bfa; }
    .tw-pop.t-element .tw-hd .tw-pop-n i { background: #10b981; }
    .tw-pop .tw-pop-n .tw-muted { color: #6b7280; font-weight: 400; }
    .tw-pop .tw-x { background: transparent; border: 0; color: #6b7280;
      font-size: 18px; cursor: pointer; padding: 0 4px; line-height: 1; }
    .tw-pop .tw-x:hover { color: #111827; }
    .tw-pop .tw-target { font: 11px 'SF Mono', ui-monospace, monospace; color: #6b7280;
      background: #f3f4f6; padding: 5px 8px; border-radius: 5px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      margin-bottom: 8px; }
    .tw-pop textarea { width: 100%; min-height: 78px; resize: vertical;
      background: #fff; color: #111827; border: 1px solid #e5e7eb;
      border-radius: 6px; padding: 8px 10px; font: inherit; box-sizing: border-box; }
    .tw-pop textarea:focus { outline: 2px solid #3b82f6; outline-offset: -1px; border-color: transparent; }
    .tw-pop .tw-severity { display: flex; gap: 4px; margin-top: 8px; }
    .tw-pop .tw-severity button { flex: 1; font: 600 10.5px inherit; padding: 5px 6px;
      border: 1px solid #e5e7eb; background: #fff; color: #6b7280; border-radius: 5px;
      cursor: pointer; text-transform: uppercase; letter-spacing: 0.04em; }
    .tw-pop .tw-severity button:hover { background: #f9fafb; }
    .tw-pop .tw-severity button.on { border-color: transparent; color: #fff; }
    .tw-pop .tw-severity button.on[data-sev="bug"]     { background: #ef4444; }
    .tw-pop .tw-severity button.on[data-sev="change"]  { background: #3b82f6; }
    .tw-pop .tw-severity button.on[data-sev="nit"]     { background: #f59e0b; }
    .tw-pop .tw-severity button.on[data-sev="idea"]    { background: #10b981; }
    .tw-pop .tw-actions { display: flex; justify-content: space-between; margin-top: 10px; gap: 6px; }
    .tw-pop .tw-actions .tw-left, .tw-pop .tw-actions .tw-right { display: flex; gap: 6px; }
    .tw-pop .tw-actions button { font: inherit; border-radius: 6px; padding: 6px 12px;
      cursor: pointer; border: 1px solid #d1d5db; background: #fff; color: #111827; }
    .tw-pop .tw-actions button:hover { background: #f3f4f6; }
    .tw-pop .tw-actions .tw-primary { background: #f97316; border-color: #f97316; color: #fff; }
    .tw-pop .tw-actions .tw-primary:hover { background: #ea580c; border-color: #ea580c; }
    .tw-pop .tw-del { color: #dc2626; border-color: #fecaca; }
    .tw-pop .tw-del:hover { background: #fef2f2; }
    .tw-pop .tw-resolve { background: #10b981; border-color: #10b981; color: #fff; }
    .tw-pop .tw-resolve:hover { background: #059669; border-color: #059669; }
    .tw-pop .tw-unresolve { background: #fff; border-color: #d1d5db; color: #6b7280; }

    .tw-svg .tw-rect-shape.resolved,
    .tw-svg .tw-pen-shape.resolved,
    .tw-svg .tw-elem-shape.resolved { opacity: 0.25; stroke-dasharray: 5 3; }
    .tw-svg .tw-badge.resolved { opacity: 0.4; }

    .tw-drawer .tw-filter { display: flex; align-items: center; gap: 6px; font-size: 11px;
      color: #94a3b8; cursor: pointer; user-select: none; }
    .tw-drawer .tw-filter input { accent-color: #3b82f6; }
    .tw-item.resolved .tw-text { text-decoration: line-through; color: #64748b; }
    .tw-item.resolved .tw-n { opacity: 0.55; }
    .tw-item.resolved::after { content: '✓'; color: #10b981; font-weight: 700;
      margin-left: 4px; font-size: 12px; }

    /* Mode banner + outline when annotating */
    .tw-mode-banner { position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
      z-index: 999998; background: #f59e0b; color: #111827;
      padding: 8px 16px; border-radius: 999px;
      font: 700 12px/1 -apple-system, 'SF Pro Text', Inter, sans-serif;
      letter-spacing: 0.04em; box-shadow: 0 6px 18px rgba(245,158,11,0.4);
      display: none; align-items: center; gap: 10px;
      animation: tw-pulse 1.8s ease-in-out infinite; }
    .tw-mode-banner.on { display: flex; }
    .tw-mode-banner kbd { background: rgba(0,0,0,0.18); color: #111827;
      padding: 2px 6px; border-radius: 4px; font: 600 10px ui-monospace, monospace; }
    @keyframes tw-pulse { 0%,100%{box-shadow:0 6px 18px rgba(245,158,11,0.4)} 50%{box-shadow:0 6px 24px rgba(245,158,11,0.7)} }
    body.tw-commenting::before { content: ''; position: fixed; inset: 0;
      border: 3px solid #f59e0b; pointer-events: none; z-index: 999997;
      box-shadow: inset 0 0 0 1px rgba(245,158,11,0.3); }

    .tw-toast { position: fixed; bottom: 18px; right: 18px; z-index: 1000000;
      background: #10b981; color: #fff; padding: 10px 16px; border-radius: 8px;
      font: 600 12px/1 -apple-system, 'SF Pro Text', Inter, sans-serif;
      box-shadow: 0 6px 18px rgba(0,0,0,0.3); pointer-events: none;
      animation: tw-fade 1.8s ease-in-out forwards; }
    @keyframes tw-fade { 0%{opacity:0;transform:translateY(6px)} 15%{opacity:1;transform:translateY(0)} 85%{opacity:1} 100%{opacity:0} }
  `;
  document.head.appendChild(css);

  // ── Pill + drawer ─────────────────────────────────────────────
  const pill = document.createElement('div');
  pill.className = 'tw-pill';
  pill.innerHTML = `
    <span class="tw-brand">Dev</span>
    <span class="tw-sep"></span>
    <button class="tw-tool" data-mode="rect"    title="Draw rectangle">▢</button>
    <button class="tw-tool" data-mode="pen"     title="Freehand pen">✎</button>
    <button class="tw-tool" data-mode="element" title="Pick an element">⊙</button>
    <span class="tw-sep"></span>
    <span class="tw-count" id="tw-count">0</span>
    <button class="tw-more" id="tw-more" title="Toggle panel">▾</button>
  `;
  document.body.appendChild(pill);

  const drawer = document.createElement('div');
  drawer.className = 'tw-drawer';
  document.body.appendChild(drawer);

  const banner = document.createElement('div');
  banner.className = 'tw-mode-banner';
  banner.innerHTML = `<span id="tw-mode-label">Annotating</span> · <kbd>Esc</kbd> to exit`;
  document.body.appendChild(banner);

  const isMap = location.pathname.startsWith('/map');
  const variantsSection = (isMap || params.has('cws')) ? `
    <section id="tw-variants">
      <h3>Variants</h3>
      <div class="tw-vrow">
        <label>CWS</label>
        <select id="tw-var-cws">
          ${['L0','L1','L2','L3'].map(k => {
            const cur = (params.get('cws') || 'L0').toUpperCase();
            return `<option value="${k}"${k === cur ? ' selected' : ''}>${k}</option>`;
          }).join('')}
        </select>
      </div>
    </section>` : '';

  drawer.innerHTML = `
    ${variantsSection}
    <section>
      <h3>
        <span>Comments <span id="tw-countsum" style="color:#64748b;font-weight:400">0 open</span></span>
      </h3>
      <button class="tw-sendall" id="tw-sendall" style="width:100%;padding:10px 14px;font-size:13px;font-weight:600;margin-bottom:10px">
        📤 Submit comments
      </button>
      <label class="tw-filter" style="margin-bottom:8px">
        <input type="checkbox" id="tw-show-resolved"> Show resolved on page
      </label>
      <div class="tw-list" id="tw-list"></div>
    </section>
    <section style="color:#64748b; font-size:10.5px; line-height:1.5;">
      <b style="color:#94a3b8;">How to use:</b> pick a tool, mark the page, add a note,
      then <em>Send to Claude</em>. Everything saves locally and persists across reloads.
      Click any badge to reopen its note.
      <br><br>
      <b style="color:#94a3b8;">Shortcuts:</b>
      <kbd style="background:#1e293b;color:#cbd5e1;padding:1px 5px;border-radius:3px;font:600 10px ui-monospace,monospace">C</kbd> pick ·
      <kbd style="background:#1e293b;color:#cbd5e1;padding:1px 5px;border-radius:3px;font:600 10px ui-monospace,monospace">R</kbd> rect ·
      <kbd style="background:#1e293b;color:#cbd5e1;padding:1px 5px;border-radius:3px;font:600 10px ui-monospace,monospace">P</kbd> pen ·
      <kbd style="background:#1e293b;color:#cbd5e1;padding:1px 5px;border-radius:3px;font:600 10px ui-monospace,monospace">Esc</kbd> back to page
    </section>
  `;

  // Wire variants
  if (variantsSection) {
    const rewrite = (kv) => {
      const q = new URLSearchParams(location.search);
      for (const [k,v] of Object.entries(kv)) q.set(k, v);
      q.set('dev', '1');
      location.search = q.toString();
    };
    drawer.querySelector('#tw-var-cws')?.addEventListener('change', e => rewrite({ cws: e.target.value }));
  }

  const countEl = pill.querySelector('#tw-count');
  const listEl  = drawer.querySelector('#tw-list');
  const sendAllBtn = drawer.querySelector('#tw-sendall');
  sendAllBtn.addEventListener('click', sendAll);
  pill.querySelector('#tw-more').addEventListener('click', () => drawer.classList.toggle('open'));
  drawer.querySelector('#tw-show-resolved').addEventListener('change', e => {
    showResolved = e.target.checked;
    renderList();
    renderShapes();
  });
  pill.querySelectorAll('.tw-tool').forEach(btn => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode === mode ? 'select' : btn.dataset.mode));
  });

  // ── SVG annotation layer ──────────────────────────────────────
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('tw-svg');
  svg.setAttribute('width', document.documentElement.scrollWidth);
  svg.setAttribute('height', document.documentElement.scrollHeight);
  document.body.appendChild(svg);
  function resizeSvg() {
    svg.setAttribute('width',  document.documentElement.scrollWidth);
    svg.setAttribute('height', document.documentElement.scrollHeight);
  }
  window.addEventListener('resize', resizeSvg);
  // Re-anchor element-type rects on scroll/resize (fixed-position SVG isn't an option — want page coords)

  let mode = 'select';
  let activeId = null;
  let capture = null, hover = null, hoverLabel = null;
  let drawing = null; // in-progress shape

  function setMode(next) {
    mode = next;
    pill.querySelectorAll('.tw-tool').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    teardownCapture();
    teardownHover();
    const commenting = (mode === 'rect' || mode === 'pen' || mode === 'element');
    document.body.classList.toggle('tw-commenting', commenting);
    banner.classList.toggle('on', commenting);
    if (commenting) {
      const label = { rect: 'Drawing rectangle', pen: 'Pen annotation', element: 'Picking element' }[mode];
      banner.querySelector('#tw-mode-label').textContent = label;
    }
    if (mode === 'rect' || mode === 'pen') setupCapture();
    else if (mode === 'element') setupHover();
  }

  // Global keyboard shortcuts: C = toggle pick, R = rect, P = pen, Esc = exit
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select, [contenteditable]')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && mode !== 'select') { e.preventDefault(); setMode('select'); return; }
    if (k === 'c') { e.preventDefault(); setMode(mode === 'element' ? 'select' : 'element'); }
    else if (k === 'r') { e.preventDefault(); setMode(mode === 'rect' ? 'select' : 'rect'); }
    else if (k === 'p') { e.preventDefault(); setMode(mode === 'pen' ? 'select' : 'pen'); }
  });

  function setupCapture() {
    capture = document.createElement('div');
    capture.className = 'tw-capture ' + mode;
    document.body.appendChild(capture);
    capture.addEventListener('mousedown', mode === 'rect' ? onRectDown : onPenDown);
  }
  function teardownCapture() { capture?.remove(); capture = null; }

  function setupHover() {
    hover = document.createElement('div');
    hover.className = 'tw-hover';
    hoverLabel = document.createElement('div');
    hoverLabel.className = 'tw-hover-label';
    document.body.appendChild(hover);
    document.body.appendChild(hoverLabel);
    document.addEventListener('mousemove', onPickMove, true);
    document.addEventListener('click',     onPickClick, true);
    document.addEventListener('keydown',   escCancel);
  }
  function teardownHover() {
    hover?.remove(); hover = null;
    hoverLabel?.remove(); hoverLabel = null;
    document.removeEventListener('mousemove', onPickMove, true);
    document.removeEventListener('click',     onPickClick, true);
    document.removeEventListener('keydown',   escCancel);
  }
  function escCancel(e) { if (e.key === 'Escape') setMode('select'); }

  // ── Rect drawing ──────────────────────────────────────────────
  let startPX, startPY;
  let liveRectEl = null;
  function onRectDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    startPX = e.pageX; startPY = e.pageY;
    liveRectEl = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    liveRectEl.setAttribute('class', 'tw-rect-shape active');
    liveRectEl.setAttribute('x', startPX); liveRectEl.setAttribute('y', startPY);
    liveRectEl.setAttribute('width', 0);   liveRectEl.setAttribute('height', 0);
    svg.appendChild(liveRectEl);
    document.addEventListener('mousemove', onRectDrag);
    document.addEventListener('mouseup', onRectUp, { once: true });
  }
  function onRectDrag(e) {
    const x = Math.min(e.pageX, startPX), y = Math.min(e.pageY, startPY);
    const w = Math.abs(e.pageX - startPX), h = Math.abs(e.pageY - startPY);
    liveRectEl.setAttribute('x', x); liveRectEl.setAttribute('y', y);
    liveRectEl.setAttribute('width', w); liveRectEl.setAttribute('height', h);
  }
  function onRectUp(e) {
    document.removeEventListener('mousemove', onRectDrag);
    const x = Math.min(e.pageX, startPX), y = Math.min(e.pageY, startPY);
    const w = Math.abs(e.pageX - startPX), h = Math.abs(e.pageY - startPY);
    liveRectEl.remove(); liveRectEl = null;
    if (w < 12 || h < 12) { setMode('select'); return; }
    addItem({ type: 'rect', rect: { x, y, w, h } });
    setMode('select');
  }

  // ── Pen drawing ───────────────────────────────────────────────
  let livePenEl = null, penPts = [];
  function onPenDown(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    penPts = [[e.pageX, e.pageY]];
    livePenEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    livePenEl.setAttribute('class', 'tw-pen-shape active');
    livePenEl.setAttribute('d', `M${e.pageX},${e.pageY}`);
    svg.appendChild(livePenEl);
    document.addEventListener('mousemove', onPenMove);
    document.addEventListener('mouseup',   onPenUp, { once: true });
  }
  function onPenMove(e) {
    const last = penPts[penPts.length-1];
    if (!last || (Math.abs(last[0]-e.pageX) + Math.abs(last[1]-e.pageY) < 3)) return;
    penPts.push([e.pageX, e.pageY]);
    livePenEl.setAttribute('d', penPts.reduce((d, p, i) => d + (i ? 'L' : 'M') + p[0] + ',' + p[1], ''));
  }
  function onPenUp() {
    document.removeEventListener('mousemove', onPenMove);
    livePenEl.remove(); livePenEl = null;
    if (penPts.length < 3) { setMode('select'); return; }
    addItem({ type: 'pen', points: penPts });
    setMode('select');
  }

  // ── Element picker ────────────────────────────────────────────
  function onPickMove(e) {
    const el = elementAt(e.clientX, e.clientY);
    if (!el) { hover.style.display = 'none'; hoverLabel.style.display = 'none'; return; }
    const r = el.getBoundingClientRect();
    hover.style.display = 'block';
    hover.style.left  = r.left + 'px';
    hover.style.top   = r.top  + 'px';
    hover.style.width  = r.width  + 'px';
    hover.style.height = r.height + 'px';
    hoverLabel.style.display = 'block';
    hoverLabel.textContent = shortSelector(el);
    hoverLabel.style.left = r.left + 'px';
    hoverLabel.style.top  = Math.max(4, r.top - 26) + 'px';
  }
  function onPickClick(e) {
    const el = elementAt(e.clientX, e.clientY);
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();
    const selector = selectorFor(el);
    const label = labelFor(el);
    const r = el.getBoundingClientRect();
    const rect = { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
    addItem({ type: 'element', selector, label, rect });
    setMode('select');
  }
  function elementAt(x, y) {
    const stack = document.elementsFromPoint(x, y);
    return stack.find(n => !n.closest?.('.tw-pill, .tw-drawer, .tw-svg, .tw-capture, .tw-hover, .tw-hover-label, .tw-pop, .tw-toast'));
  }

  // ── Add item + open its note card ─────────────────────────────
  function addItem(partial) {
    const t = {
      id: crypto.randomUUID?.() || String(Date.now() + Math.random()),
      ...partial,
      text: '', severity: 'change',
      ts: new Date().toISOString(),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      url: location.href,
    };
    items.push(t);
    persist();
    renderShapes();
    renderList();
    openPop(t.id);
  }

  // ── Render all shapes ─────────────────────────────────────────
  function renderShapes() {
    // Clear all existing shapes
    [...svg.querySelectorAll('.tw-rect-shape, .tw-pen-shape, .tw-elem-shape, .tw-badge')]
      .forEach(n => n.remove());
    items.forEach((t, i) => {
      // Hide resolved shapes from the canvas entirely (unless user flipped the toggle)
      if (t.resolved && !showResolved) return;
      const n = i + 1;
      const active = t.id === activeId;
      const resolvedClass = t.resolved ? ' resolved' : '';
      if (t.type === 'rect') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('class', 'tw-rect-shape' + (active ? ' active' : '') + resolvedClass);
        r.setAttribute('x', t.rect.x); r.setAttribute('y', t.rect.y);
        r.setAttribute('width', t.rect.w); r.setAttribute('height', t.rect.h);
        r.addEventListener('click', ev => { ev.stopPropagation(); openPop(t.id); });
        svg.appendChild(r);
        badge(t.rect.x, t.rect.y, n, 'rect', active);
      } else if (t.type === 'pen') {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('class', 'tw-pen-shape' + (active ? ' active' : '') + resolvedClass);
        p.setAttribute('d', t.points.reduce((d, pt, i) => d + (i ? 'L' : 'M') + pt[0] + ',' + pt[1], ''));
        p.addEventListener('click', ev => { ev.stopPropagation(); openPop(t.id); });
        svg.appendChild(p);
        badge(t.points[0][0], t.points[0][1], n, 'pen', active);
      } else if (t.type === 'element') {
        const el = (() => { try { return document.querySelector(t.selector); } catch { return null; } })();
        let rect = t.rect;
        if (el) {
          const r = el.getBoundingClientRect();
          rect = { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height };
          t.rect = rect; // update to current position
        }
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('class', 'tw-elem-shape' + (active ? ' active' : '') + resolvedClass);
        r.setAttribute('x', rect.x); r.setAttribute('y', rect.y);
        r.setAttribute('width', rect.w); r.setAttribute('height', rect.h);
        r.addEventListener('click', ev => { ev.stopPropagation(); openPop(t.id); });
        svg.appendChild(r);
        badge(rect.x, rect.y, n, 'element', active);
      }
    });
  }
  function badge(x, y, n, type, active) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'tw-badge');
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', 9);
    c.setAttribute('fill', active ? '#60a5fa' :
      type === 'pen' ? '#a78bfa' :
      type === 'element' ? '#10b981' : '#fbbf24');
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    t.setAttribute('x', x); t.setAttribute('y', y + 4);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('fill', type === 'element' ? '#fff' : '#111827');
    t.setAttribute('font-size', '10');
    t.setAttribute('font-weight', '700');
    t.textContent = n;
    g.appendChild(c); g.appendChild(t);
    svg.appendChild(g);
  }

  // ── Comments list (drawer) ────────────────────────────────────
  let showResolved = false;
  function renderList() {
    const open = items.filter(t => !t.resolved).length;
    const closed = items.length - open;
    const sum = drawer.querySelector('#tw-countsum');
    if (sum) sum.textContent = `${open} open${closed ? ` · ${closed} resolved` : ''}`;
    if (!items.length) {
      listEl.innerHTML = `<div class="tw-empty">No comments yet. Pick a tool to start.</div>`;
      sendAllBtn.disabled = true;
      return;
    }
    const visible = items.filter(t => showResolved || !t.resolved);
    sendAllBtn.disabled = !visible.length;
    if (!visible.length) {
      listEl.innerHTML = `<div class="tw-empty">All ${items.length} comments resolved. ✓</div>`;
      return;
    }
    listEl.innerHTML = visible.map(t => {
      const i = items.indexOf(t);
      const tag = targetString(t);
      const txt = t.text || '';
      const submitted = t.submittedAt && !t.resolved
        ? `<span style="color:#3b82f6;font-size:10px;margin-left:6px">· submitted ${timeAgo(t.submittedAt)}</span>`
        : '';
      return `<div class="tw-item t-${t.type}${t.id === activeId ? ' active' : ''}${t.resolved ? ' resolved' : ''}" data-id="${t.id}">
        <span class="tw-n">${i + 1}</span>
        <div class="tw-body">
          <div class="tw-tag">${escapeHtml(tag)}${submitted}</div>
          <div class="tw-text${txt ? '' : ' empty'}">${escapeHtml(txt || '(empty)')}</div>
        </div>
        <button class="tw-del" title="Delete" data-del="${t.id}">×</button>
      </div>`;
    }).join('');
    listEl.querySelectorAll('.tw-item').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('[data-del]')) return;
        openPop(row.dataset.id);
      });
    });
    listEl.querySelectorAll('[data-del]').forEach(b => {
      b.addEventListener('click', e => {
        e.stopPropagation();
        deleteItem(b.dataset.del);
      });
    });
  }
  function updateCounts() {
    countEl.textContent = items.length;
    sendAllBtn.disabled = !items.length;
  }

  // ── Note card popover ─────────────────────────────────────────
  function openPop(id) {
    closePop();
    const t = items.find(x => x.id === id);
    if (!t) return;
    activeId = id;
    renderShapes(); renderList();
    const r = anchorRectFor(t);
    const pop = document.createElement('div');
    pop.className = `tw-pop t-${t.type}`;
    pop.id = 'tw-pop-live';
    const right = r.x + r.w + 14;
    const fitsRight = right + 320 < Math.max(document.documentElement.scrollWidth, window.innerWidth + window.scrollX);
    pop.style.left = (fitsRight ? right : Math.max(8, r.x - 334)) + 'px';
    pop.style.top  = Math.max(8 + window.scrollY, r.y) + 'px';
    const n = items.indexOf(t) + 1;
    pop.innerHTML = `
      <div class="tw-hd">
        <span class="tw-pop-n"><i></i> Comment #${n}
          <span class="tw-muted">${t.type}</span></span>
        <button class="tw-x" aria-label="Close">×</button>
      </div>
      <div class="tw-target" title="${escapeHtml(targetString(t))}">${escapeHtml(targetString(t))}</div>
      <textarea placeholder="What should change, and why?">${escapeHtml(t.text)}</textarea>
      <div class="tw-severity">
        ${['bug','change','nit','idea'].map(s =>
          `<button data-sev="${s}"${t.severity === s ? ' class="on"' : ''}>${s}</button>`).join('')}
      </div>
      <div class="tw-actions">
        <div class="tw-left"><button class="tw-del">Delete</button></div>
        <div class="tw-right">
          ${t.resolved
            ? `<button class="tw-unresolve">Reopen</button>`
            : `<button class="tw-resolve tw-primary" title="Mark this comment resolved and hide it from the page">✓ Resolve</button>`}
        </div>
      </div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px solid #f3f4f6;font-size:11px;color:#6b7280;line-height:1.4">
        Use <b>Submit comments</b> in the panel to send all open feedback to Claude in one batch.
      </div>
    `;
    document.body.appendChild(pop);
    const ta = pop.querySelector('textarea');
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.addEventListener('input', e => { t.text = e.target.value; persist(); renderList(); });
    pop.querySelector('.tw-x').addEventListener('click', closePop);
    pop.querySelectorAll('.tw-severity button').forEach(b => {
      b.addEventListener('click', () => {
        t.severity = b.dataset.sev;
        persist();
        pop.querySelectorAll('.tw-severity button').forEach(x => x.classList.toggle('on', x === b));
      });
    });
    pop.querySelector('.tw-del').addEventListener('click', () => deleteItem(t.id));
    pop.querySelector('.tw-resolve')?.addEventListener('click', () => {
      t.resolved = true; t.resolvedAt = new Date().toISOString();
      persist(); renderShapes(); renderList(); toast('✓ Resolved'); closePop();
    });
    pop.querySelector('.tw-unresolve')?.addEventListener('click', () => {
      t.resolved = false; delete t.resolvedAt;
      persist(); renderShapes(); renderList(); closePop(); openPop(t.id);
    });
    document.addEventListener('keydown', escCloseKey);
  }
  function closePop() {
    activeId = null;
    document.getElementById('tw-pop-live')?.remove();
    document.removeEventListener('keydown', escCloseKey);
    renderShapes(); renderList();
  }
  function escCloseKey(e) { if (e.key === 'Escape') closePop(); }
  function deleteItem(id) {
    const i = items.findIndex(x => x.id === id);
    if (i >= 0) { items.splice(i, 1); persist(); renderShapes(); renderList(); closePop(); }
  }

  // ── Helpers ───────────────────────────────────────────────────
  function anchorRectFor(t) {
    if (t.type === 'pen') {
      const xs = t.points.map(p => p[0]), ys = t.points.map(p => p[1]);
      const x = Math.min(...xs), y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    return t.rect || { x: 0, y: 0, w: 0, h: 0 };
  }
  function targetString(t) {
    if (t.type === 'element') return t.selector + (t.label ? ` · ${t.label}` : '');
    if (t.type === 'pen') {
      const x = Math.round(t.points[0][0]), y = Math.round(t.points[0][1]);
      return `pen · ${t.points.length}pts · from (${x}, ${y})`;
    }
    const r = t.rect; return `rect · ${Math.round(r.w)}×${Math.round(r.h)}px at (${Math.round(r.x)}, ${Math.round(r.y)}) · near: ${regionLabel(r)}`;
  }
  function regionLabel(rect) {
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    const stack = document.elementsFromPoint(cx - window.scrollX, cy - window.scrollY) || [];
    const el = stack.find(n => !n.closest?.('.tw-pill, .tw-drawer, .tw-svg, .tw-capture, .tw-hover, .tw-hover-label, .tw-pop'));
    return el ? labelFor(el) : '(unknown)';
  }
  function selectorFor(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    const parts = [];
    let node = el;
    for (let depth = 0; node && node !== document.body && depth < 5; depth++, node = node.parentElement) {
      let s = node.tagName.toLowerCase();
      if (typeof node.className === 'string' && node.className) {
        const cls = node.className.trim().split(/\s+/).filter(c => c && !c.startsWith('tw-')).slice(0, 2);
        if (cls.length) s += '.' + cls.map(c => CSS.escape(c)).join('.');
      }
      const sibs = [...(node.parentElement?.children || [])].filter(c => c.tagName === node.tagName);
      if (sibs.length > 1) s += `:nth-of-type(${sibs.indexOf(node) + 1})`;
      parts.unshift(s);
      if (node.id) { parts[0] = '#' + CSS.escape(node.id); break; }
    }
    return parts.join(' > ');
  }
  function shortSelector(el) {
    const tag = el.tagName.toLowerCase();
    const id  = el.id ? '#' + el.id : '';
    const cls = (typeof el.className === 'string' && el.className)
      ? '.' + el.className.trim().split(/\s+/).filter(c => !c.startsWith('tw-')).slice(0, 2).join('.') : '';
    return tag + id + cls;
  }
  function labelFor(el) {
    const txt = (el.textContent || '').trim().slice(0, 50).replace(/\s+/g, ' ');
    return shortSelector(el) + (txt ? ` "${txt}"` : '');
  }

  // ── Markdown export ───────────────────────────────────────────
  function mdOne(t, n) {
    const header = `### #${n} · ${t.type} · ${t.severity}`;
    const target = `\`${targetString(t)}\``;
    const body = t.text?.trim() || '_(no note)_';
    return `${header}\n${target}\n${body}`;
  }
  function mdHeader() {
    return `## Catchment feedback · ${location.href}\n_viewport: ${window.innerWidth}×${window.innerHeight} · ${new Date().toLocaleString()}_`;
  }
  async function submit(markdown, items_payload, kind) {
    // Try the local POST endpoint first — agent reads the inbox file directly.
    try {
      const r = await fetch('/api/dev-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind, markdown,
          page: location.pathname + location.search,
          url: location.href,
          viewport: { w: window.innerWidth, h: window.innerHeight },
          ts: new Date().toISOString(),
          items: items_payload,
        }),
      });
      if (r.ok) return 'submitted';
    } catch (_) { /* endpoint unavailable — fall through to clipboard */ }
    // Fallback: copy to clipboard (production / sans-endpoint behavior).
    try { await navigator.clipboard?.writeText(markdown); return 'clipboard'; }
    catch (_) { return 'failed'; }
  }
  async function sendAll() {
    const open = items.filter(t => !t.resolved);
    if (!open.length) { toast('No open comments'); return; }
    const md = mdHeader() + '\n\n' + open.map(t => mdOne(t, items.indexOf(t) + 1)).join('\n\n');
    const result = await submit(md, open, 'all');
    if (result === 'submitted' || result === 'clipboard') {
      const now = new Date().toISOString();
      open.forEach(t => { t.submittedAt = now; });
      persist();
      renderList();
      renderShapes();
    }
    toast(
      result === 'submitted' ? `✓ Submitted ${open.length} comment${open.length>1?'s':''} to agent` :
      result === 'clipboard' ? `Copied ${open.length} comment${open.length>1?'s':''} to clipboard` :
      'Send failed'
    );
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'tw-toast'; el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }
  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function timeAgo(iso) {
    const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60)    return `${s}s ago`;
    if (s < 3600)  return `${Math.round(s/60)}m ago`;
    if (s < 86400) return `${Math.round(s/3600)}h ago`;
    return `${Math.round(s/86400)}d ago`;
  }

  // Re-anchor element rects on window events
  window.addEventListener('scroll', () => { if (items.some(t => t.type === 'element')) renderShapes(); }, { passive: true });
  window.addEventListener('resize', () => { resizeSvg(); renderShapes(); });

  renderShapes();
  renderList();
  updateCounts();
  console.log(`[tweaks v2] ready · page=${pageKey} · ${items.length} saved`);
})();
