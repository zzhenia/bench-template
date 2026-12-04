/* core/ui/overflow — a row of icon buttons that does not fit folds its last icons into a ⋯ button.
   Load once per page: <script src="/core-ui/overflow/overflow.js"></script>. Nothing to call.

   A row = a flex row (no wrap) with two or more icon items as children. An icon item is a button,
   link or [role=button] that shows an icon (svg/img) and at most a few characters of text, or a
   group made only of such buttons (a segmented control). Icons never squash: when a row runs past
   its own edge, a clipping ancestor or the window, the last icons are hidden and a ⋯ button lists
   them (icon + title). A menu entry clicks the hidden original, so the app's handlers run unchanged.
   Rows are found again whenever the page re-renders; sizes are watched with ResizeObserver.
   An element with data-ovf-off (a bar that folds its own buttons) is left alone, with all it holds. */
(function () {
  if (window.__coreOverflow) return;
  window.__coreOverflow = true;

  const css = `
[data-ovf-row] { min-width: 0; max-width: 100%; flex-shrink: 1; }
[data-ovf-row] > [data-ovf-item], [data-ovf-row] > [data-ovf-item] > * { flex-shrink: 0; }
[data-ovf-hid] { display: none !important; }
.ovf-more { flex-shrink: 0; }
.ovf-more svg.ovf-dots { width: 16px; height: 16px; display: block; }
.ovf-menu { position: fixed; z-index: 2147483000; min-width: 160px; max-width: 280px; max-height: 70vh; overflow: auto;
  padding: 4px; border-radius: 8px; border: 1px solid var(--cardb, rgba(128,128,128,.35));
  background: var(--card, var(--bg, #1b1d24)); color: var(--tx, inherit); box-shadow: 0 8px 24px rgba(0,0,0,.28);
  font: 13px/1.3 var(--sans, system-ui, sans-serif); }
.ovf-menu button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px; border: 0; border-radius: 6px;
  background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.ovf-menu button:hover:not([disabled]) { background: var(--shade, rgba(128,128,128,.16)); }
.ovf-menu button[disabled] { opacity: .4; cursor: default; }
.ovf-menu button.on { color: var(--ac, inherit); }
.ovf-menu .ovf-ic { width: 16px; height: 16px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
.ovf-menu .ovf-ic svg, .ovf-menu .ovf-ic img { width: 16px; height: 16px; display: block; }
.ovf-menu .ovf-sep { height: 1px; margin: 4px 6px; background: var(--cardb, rgba(128,128,128,.3)); }`;
  const st = document.createElement('style');
  st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  const DOTS = '<svg class="ovf-dots i" viewBox="0 0 24 24" fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
  const BTN = 'button, a[href], [role=button]';

  const shown = el => el.getClientRects().length > 0 || el.hasAttribute('data-ovf-hid');
  const isIconBtn = el => el.matches(BTN) && !el.classList.contains('ovf-more') &&
    !!el.querySelector('svg, img') && (el.textContent || '').trim().length <= 3;
  const isIconItem = el => isIconBtn(el) ||
    (el.children.length > 0 && !el.matches(BTN) && [...el.children].every(c => !shown(c) || isIconBtn(c)) &&
     [...el.children].some(isIconBtn));
  const isFlexRow = el => {
    const s = getComputedStyle(el);
    return (s.display === 'flex' || s.display === 'inline-flex') && !s.flexDirection.startsWith('column') && s.flexWrap === 'nowrap';
  };
  const iconKids = el => [...el.children].filter(c => !c.classList.contains('ovf-more') && shown(c) && isIconItem(c));

  // The row an icon button belongs to: the highest flex row reached through pure icon groups.
  function rowOf(btn) {
    let cur = btn, row = null;
    while (cur.parentElement && cur.parentElement !== document.body) {
      const p = cur.parentElement;
      if (!isFlexRow(p) || iconKids(p).length < 2) break;
      row = p;
      if (!isIconItem(p)) break;
      cur = p;
    }
    return row;
  }

  const rows = new Set();
  const ro = new ResizeObserver(entries => { for (const e of entries) schedule(e.target.__ovfRows || [e.target]); });
  let pending = new Set(), raf = 0;
  function schedule(list) {
    for (const r of list) pending.add(r);
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; const p = pending; pending = new Set(); p.forEach(fit); });
  }

  function clipAncestor(el) {
    for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const o = getComputedStyle(a).overflowX;
      if (o !== 'visible') return a;
    }
    return null;
  }
  function watch(el, row) {
    if (!el) return;
    (el.__ovfRows = el.__ovfRows || new Set()).add(row);
    ro.observe(el);
  }

  function adopt(row) {
    if (rows.has(row)) return;
    rows.add(row);
    row.setAttribute('data-ovf-row', '');
    watch(row, row); watch(row.parentElement, row); watch(clipAncestor(row), row);
  }

  function bounds(row) {
    const r = row.getBoundingClientRect(), s = getComputedStyle(row);
    let L = r.left + parseFloat(s.paddingLeft), R = r.right - parseFloat(s.paddingRight);
    for (let a = row.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      if (getComputedStyle(a).overflowX === 'visible') continue;
      const b = a.getBoundingClientRect();
      L = Math.max(L, b.left + a.clientLeft); R = Math.min(R, b.left + a.clientLeft + a.clientWidth);
    }
    return [Math.max(L, 0), Math.min(R, document.documentElement.clientWidth)];
  }

  function fit(row) {
    if (!row.isConnected) { rows.delete(row); return; }
    let more = [...row.children].find(c => c.classList.contains('ovf-more'));
    row.querySelectorAll(':scope > [data-ovf-hid]').forEach(c => c.removeAttribute('data-ovf-hid'));
    if (!row.getClientRects().length) return;
    const items = iconKids(row);
    items.forEach(c => c.setAttribute('data-ovf-item', ''));
    if (more) more.remove();
    const keep = more;
    const out = el => { const b = el.getBoundingClientRect(), [L, R] = bounds(row); return b.right > R + .5 || b.left < L - .5; };
    if (!items.some(out)) { row.__ovfHidden = []; return; }
    more = keep || makeMore(row, items[items.length - 1]);
    items[items.length - 1].after(more);
    const hidden = [];
    for (let i = items.length - 1; i >= 0; i--) {
      if (!items.some(c => !c.hasAttribute('data-ovf-hid') && out(c)) && !out(more)) break;
      items[i].setAttribute('data-ovf-hid', '');
      hidden.unshift(items[i]);
    }
    row.__ovfHidden = hidden;
  }

  function makeMore(row, like) {
    const b = document.createElement('button');
    const proto = like.matches(BTN) ? like : like.querySelector(BTN);
    b.className = (proto ? [...proto.classList].filter(c => !/^(on|spin|active|sel)$/.test(c)).join(' ') + ' ' : '') + 'ovf-more';
    b.type = 'button';
    b.title = 'More';
    b.setAttribute('aria-label', 'More');
    b.innerHTML = DOTS;
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); toggleMenu(row, b); });
    return b;
  }

  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function toggleMenu(row, anchor) {
    if (menu && menu.__anchor === anchor) return closeMenu();
    closeMenu();
    const m = document.createElement('div');
    m.className = 'ovf-menu';
    m.__anchor = anchor;
    let sepNext = false;
    const sep = () => { if (m.lastChild && !m.lastChild.classList.contains('ovf-sep')) m.appendChild(Object.assign(document.createElement('div'), { className: 'ovf-sep' })); };
    (row.__ovfHidden || []).forEach(item => {
      const btns = isIconBtn(item) ? [item] : [...item.children].filter(isIconBtn);
      if (btns.length > 1 || sepNext) sep();
      sepNext = btns.length > 1;
      btns.forEach(orig => {
        const e = document.createElement('button');
        e.type = 'button';
        if (orig.disabled || orig.getAttribute('aria-disabled') === 'true') e.disabled = true;
        if (orig.classList.contains('on') || orig.getAttribute('aria-pressed') === 'true') e.classList.add('on');
        const ic = document.createElement('span');
        ic.className = 'ovf-ic';
        const g = orig.querySelector('svg, img');
        if (g) ic.appendChild(g.cloneNode(true));
        const t = document.createElement('span');
        t.textContent = orig.title || orig.getAttribute('aria-label') || orig.textContent.trim() || '';
        e.append(ic, t);
        e.addEventListener('click', ev => { ev.stopPropagation(); closeMenu(); orig.click(); });
        m.appendChild(e);
      });
    });
    document.body.appendChild(m);
    const a = anchor.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    m.style.left = Math.max(4, Math.min(a.right - w, vw - w - 4)) + 'px';
    m.style.top = (a.bottom + 4 + h > vh && a.top - 4 - h > 0 ? a.top - 4 - h : a.bottom + 4) + 'px';
    menu = m;
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target) && !menu.__anchor.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); }, true);
  addEventListener('scroll', e => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  addEventListener('resize', () => { closeMenu(); schedule(rows); });

  // Find rows in a subtree.
  function scan(root) {
    const found = new Set();
    const btns = root.matches && root.matches(BTN) ? [root] : [];
    btns.push(...(root.querySelectorAll ? root.querySelectorAll(BTN) : []));
    for (const b of btns) {
      if (!isIconBtn(b) || b.closest('.ovf-menu, [data-ovf-off]')) continue;
      const r = rowOf(b);
      if (r) found.add(r);
    }
    found.forEach(adopt);
    schedule(found);
  }

  const own = n => n.nodeType === 1 && (n.classList.contains('ovf-more') || n.classList.contains('ovf-menu'));
  const mo = new MutationObserver(muts => {
    const roots = new Set();
    for (const m of muts) {
      if (m.target.closest && m.target.closest('.ovf-menu')) continue;
      const add = [...m.addedNodes].filter(n => !own(n));
      if (add.length) roots.add(m.target.nodeType === 1 ? m.target : m.target.parentElement);
      for (const n of m.removedNodes) if (menu && !own(n) && n.nodeType === 1 && n.contains(menu.__anchor)) closeMenu();
    }
    if (menu && !menu.__anchor.isConnected) closeMenu();
    if (!roots.size) return;
    queueMicrotask(() => requestAnimationFrame(() => roots.forEach(r => r && r.isConnected && scan(r))));
  });

  function start() {
    scan(document.body);
    mo.observe(document.body, { childList: true, subtree: true });
    if (document.fonts) document.fonts.ready.then(() => schedule(rows));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
