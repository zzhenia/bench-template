/* Shift+drop from Finder into any text box (a chat's message box, a textarea, an input, a contenteditable): the full
   paths of the dropped files and folders are typed in at the caret, quoted as in a shell, the same as a terminal tab.
   A drop without Shift keeps the page's own meaning (attach, upload). The browser never says where a dropped file
   lives, so the Mac helper (helper.py, GET /paths) finds it by name, size and date.
   Load once per page: <script src="/core-ui/terminal/droppath.js"></script>. Helper addresses come from
   window.BENCH_TERM_URLS, else GET /api/term-urls ({urls: ["ws://…", "wss://…"]}). */
(() => {
  if (window.BenchDropPath) return;
  let urls = null;
  async function helperUrls() {
    if (window.BENCH_TERM_URLS) return window.BENCH_TERM_URLS;
    if (!urls) { try { const r = await fetch('/api/term-urls'); urls = r.ok ? (await r.json()).urls || [] : []; } catch (e) { urls = []; } }
    return urls;
  }
  const textBox = el => el && el.closest && el.closest('textarea, input:not([type]), input[type=text], input[type=search], [contenteditable=""], [contenteditable=true]');
  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  function note(t) {
    let n = document.getElementById('bench-droppath-note');
    if (!n) { n = document.createElement('div'); n.id = 'bench-droppath-note';
      n.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:99999;font:12px/1.4 system-ui,sans-serif;padding:6px 10px;border-radius:6px;background:rgba(30,32,38,.92);color:#e8e4dd;pointer-events:none;display:none';
      document.body.appendChild(n); }
    n.textContent = t; n.style.display = 'block'; clearTimeout(note.t); note.t = setTimeout(() => { n.style.display = 'none'; }, 3500);
  }
  async function resolve(items) {
    const q = encodeURIComponent(JSON.stringify(items));
    for (const u of await helperUrls()) {
      try { const r = await fetch(u.replace(/^ws/, 'http') + '/paths?items=' + q, { signal: AbortSignal.timeout(10000) }); if (r.ok) return await r.json(); } catch (e) {}
    }
    return null;
  }
  function insert(box, text) {
    box.focus();
    if (box.isContentEditable || box.closest('[contenteditable]')) { document.execCommand('insertText', false, text); return; }
    const s = box.selectionStart ?? box.value.length, en = box.selectionEnd ?? s;
    if (!document.execCommand('insertText', false, text)) { box.setRangeText(text, s, en, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  addEventListener('dragover', e => { if (!e.shiftKey || !hasFiles(e) || !textBox(e.target)) return;
    e.preventDefault(); e.stopImmediatePropagation(); e.dataTransfer.dropEffect = 'copy'; }, true);
  addEventListener('drop', async e => {
    const box = textBox(e.target); if (!e.shiftKey || !hasFiles(e) || !box) return;
    e.preventDefault(); e.stopImmediatePropagation();
    document.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
    const items = [...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => { const f = i.getAsFile(), en = i.webkitGetAsEntry && i.webkitGetAsEntry();
      return f && { name: f.name, size: f.size, mtime: f.lastModified, dir: !!(en && en.isDirectory) }; }).filter(Boolean);
    if (!items.length) return;
    const r = await resolve(items);
    if (!r) return note('Mac helper not reachable: paths need the Mac');
    if (r.typed) insert(box, r.typed + ' ');
    if (r.paths.length < items.length) note(r.paths.length ? `${items.length - r.paths.length} of ${items.length} not found on the Mac` : 'Not found on the Mac');
  }, true);
  window.BenchDropPath = { resolve };
})();
