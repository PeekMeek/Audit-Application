/* Photo editor: crop and draw on a photo.
   AAEditor.open(photo, { mode: 'crop' | 'draw', title }) -> Promise of the edited photo, or null if cancelled.
   A photo is { dataUrl, w, h }. */
(function () {
  'use strict';
  const COLORS = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#000000', '#ffffff'];
  const SIZES = { S: 0.004, M: 0.008, L: 0.016 }; // fraction of the photo's longer side

  let st = null; // editor state while open

  function build() {
    const root = document.createElement('div');
    root.className = 'editor'; root.hidden = true;
    root.innerHTML = `
      <div class="ed-top">
        <button class="ed-btn" data-act="cancel">Cancel</button>
        <span class="ed-title"></span>
        <button class="ed-btn ed-done" data-act="done">Done</button>
      </div>
      <div class="ed-stage"><canvas class="ed-canvas"></canvas></div>
      <div class="ed-bottom">
        <div class="ed-tabs">
          <button class="ed-tab" data-mode="crop">✂︎ Crop</button>
          <button class="ed-tab" data-mode="draw">✎ Draw</button>
        </div>
        <div class="ed-tools ed-tools-crop">
          <button class="ed-btn" data-act="reset-crop">Reset crop</button>
          <span class="ed-hint">Drag the corners or edges, or drag inside to move.</span>
        </div>
        <div class="ed-tools ed-tools-draw">
          <div class="ed-colors">${COLORS.map(c => `<button class="ed-color" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
          <div class="ed-sizes">${Object.keys(SIZES).map(k => `<button class="ed-size" data-size="${k}">${k}</button>`).join('')}</div>
          <button class="ed-btn" data-act="undo">↶ Undo</button>
        </div>
      </div>`;
    document.body.append(root);
    return root;
  }
  let root = null;

  function open(photo, opts) {
    opts = opts || {};
    if (!root) { root = build(); wire(); }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        st = {
          img, W: img.naturalWidth, H: img.naturalHeight,
          crop: { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight },
          strokes: [], color: COLORS[0], size: 'M', mode: opts.mode || 'crop',
          drag: null, resolve
        };
        root.querySelector('.ed-title').textContent = opts.title || 'Edit photo';
        root.hidden = false;
        document.body.classList.add('no-scroll');
        setMode(st.mode); syncTools(); layout();
      };
      img.onerror = () => resolve(null);
      img.src = photo.dataUrl;
    });
  }

  function close(result) {
    root.hidden = true;
    document.body.classList.remove('no-scroll');
    const r = st.resolve; st = null; r(result);
  }

  function wire() {
    const cv = root.querySelector('.ed-canvas');
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || !st) return;
      if (b.dataset.mode) setMode(b.dataset.mode);
      if (b.dataset.color) { st.color = b.dataset.color; syncTools(); }
      if (b.dataset.size) { st.size = b.dataset.size; syncTools(); }
      const act = b.dataset.act;
      if (act === 'cancel') close(null);
      if (act === 'done') close(render());
      if (act === 'undo') { st.strokes.pop(); draw(); }
      if (act === 'reset-crop') { st.crop = { x: 0, y: 0, w: st.W, h: st.H }; draw(); }
    });
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    window.addEventListener('resize', () => { if (st) layout(); });
  }

  function setMode(m) {
    st.mode = m;
    root.querySelectorAll('.ed-tab').forEach(t => t.classList.toggle('on', t.dataset.mode === m));
    root.querySelector('.ed-tools-crop').hidden = m !== 'crop';
    root.querySelector('.ed-tools-draw').hidden = m !== 'draw';
    layout();
  }
  function syncTools() {
    root.querySelectorAll('.ed-color').forEach(b => b.classList.toggle('on', b.dataset.color === st.color));
    root.querySelectorAll('.ed-size').forEach(b => b.classList.toggle('on', b.dataset.size === st.size));
  }

  // What part of the photo is on screen: the whole photo while cropping, only the kept part while drawing.
  function viewRect() { return st.mode === 'crop' ? { x: 0, y: 0, w: st.W, h: st.H } : st.crop; }

  function layout() {
    if (!st) return;
    const stage = root.querySelector('.ed-stage'), cv = root.querySelector('.ed-canvas');
    const v = viewRect();
    const pad = 16, maxW = stage.clientWidth - pad * 2, maxH = stage.clientHeight - pad * 2;
    const k = Math.min(maxW / v.w, maxH / v.h);
    const dpr = window.devicePixelRatio || 1;
    st.scale = k; st.view = v;
    cv.style.width = Math.round(v.w * k) + 'px'; cv.style.height = Math.round(v.h * k) + 'px';
    cv.width = Math.round(v.w * k * dpr); cv.height = Math.round(v.h * k * dpr);
    st.dpr = dpr;
    draw();
  }

  function strokeWidth(size) { return Math.max(2, Math.max(st.W, st.H) * SIZES[size]); }

  function paintStrokes(ctx) {
    for (const s of st.strokes) {
      ctx.strokeStyle = s.color; ctx.lineWidth = strokeWidth(s.size); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      s.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (s.pts.length === 1) ctx.lineTo(s.pts[0].x + 0.1, s.pts[0].y);
      ctx.stroke();
    }
  }

  function draw() {
    const cv = root.querySelector('.ed-canvas'), ctx = cv.getContext('2d');
    const v = st.view, k = st.scale * st.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
    ctx.drawImage(st.img, 0, 0);
    paintStrokes(ctx);
    if (st.mode === 'crop') {
      const c = st.crop;
      ctx.fillStyle = 'rgba(0,0,0,.55)';
      ctx.beginPath(); ctx.rect(0, 0, st.W, st.H); ctx.rect(c.x, c.y, c.w, c.h); ctx.fill('evenodd');
      const lw = 2 / st.scale;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.strokeRect(c.x, c.y, c.w, c.h);
      // rule-of-thirds guides
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = lw / 2; ctx.beginPath();
      for (let i = 1; i < 3; i++) { ctx.moveTo(c.x + c.w * i / 3, c.y); ctx.lineTo(c.x + c.w * i / 3, c.y + c.h); ctx.moveTo(c.x, c.y + c.h * i / 3); ctx.lineTo(c.x + c.w, c.y + c.h * i / 3); }
      ctx.stroke();
      // corner handles
      const hs = 22 / st.scale, t = 5 / st.scale;
      ctx.fillStyle = '#fff';
      for (const [hx, hy, sx, sy] of [[c.x, c.y, 1, 1], [c.x + c.w, c.y, -1, 1], [c.x, c.y + c.h, 1, -1], [c.x + c.w, c.y + c.h, -1, -1]]) {
        ctx.fillRect(sx > 0 ? hx - t / 2 : hx - hs + t / 2, hy - t / 2, hs, t);
        ctx.fillRect(hx - t / 2, sy > 0 ? hy - t / 2 : hy - hs + t / 2, t, hs);
      }
    }
  }

  function toImage(e) {
    const r = root.querySelector('.ed-canvas').getBoundingClientRect();
    return { x: st.view.x + (e.clientX - r.left) / st.scale, y: st.view.y + (e.clientY - r.top) / st.scale };
  }

  function down(e) {
    if (!st) return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    const p = toImage(e);
    if (st.mode === 'draw') {
      st.drag = { stroke: { color: st.color, size: st.size, pts: [p] } };
      st.strokes.push(st.drag.stroke); draw(); return;
    }
    const c = st.crop, tol = 28 / st.scale;
    const near = (a, b) => Math.abs(a - b) <= tol;
    const inY = p.y > c.y - tol && p.y < c.y + c.h + tol, inX = p.x > c.x - tol && p.x < c.x + c.w + tol;
    const edges = {
      l: near(p.x, c.x) && inY, r: near(p.x, c.x + c.w) && inY,
      t: near(p.y, c.y) && inX, b: near(p.y, c.y + c.h) && inX
    };
    const any = edges.l || edges.r || edges.t || edges.b;
    const inside = p.x > c.x && p.x < c.x + c.w && p.y > c.y && p.y < c.y + c.h;
    if (any || inside) st.drag = { edges: any ? edges : null, start: p, orig: Object.assign({}, c) };
  }

  function move(e) {
    if (!st || !st.drag) return;
    const p = toImage(e);
    if (st.mode === 'draw') { st.drag.stroke.pts.push(p); draw(); return; }
    const d = st.drag, o = d.orig, dx = p.x - d.start.x, dy = p.y - d.start.y, min = Math.max(20, Math.min(st.W, st.H) * 0.05);
    let { x, y, w, h } = o;
    if (!d.edges) {
      x = Math.min(Math.max(0, o.x + dx), st.W - o.w); y = Math.min(Math.max(0, o.y + dy), st.H - o.h);
    } else {
      if (d.edges.l) { x = Math.min(Math.max(0, o.x + dx), o.x + o.w - min); w = o.x + o.w - x; }
      if (d.edges.r) { w = Math.min(Math.max(min, o.w + dx), st.W - o.x); }
      if (d.edges.t) { y = Math.min(Math.max(0, o.y + dy), o.y + o.h - min); h = o.y + o.h - y; }
      if (d.edges.b) { h = Math.min(Math.max(min, o.h + dy), st.H - o.y); }
    }
    st.crop = { x, y, w, h };
    draw();
  }

  function up() { if (st) st.drag = null; }

  // Flatten: the kept part of the photo with the drawing on top.
  function render() {
    const c = st.crop;
    const cv = document.createElement('canvas');
    cv.width = Math.round(c.w); cv.height = Math.round(c.h);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.translate(-c.x, -c.y);
    ctx.drawImage(st.img, 0, 0);
    paintStrokes(ctx);
    return { dataUrl: cv.toDataURL('image/jpeg', 0.88), w: cv.width, h: cv.height };
  }

  window.AAEditor = { open };
})();
