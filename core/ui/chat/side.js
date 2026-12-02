/* The chat sidebar of a bench app: /chat (chat.html) in a frame on the right, resizable, ⌘] opens and closes it.
   The frame is made on first opening and kept, so a half-typed message and open terminals survive closing it.
   Load once: <script src="/core-ui/chat/side.js"></script>. Any element with [data-chat-toggle] opens and closes it
   and gets .on while it is open. The page may set window.benchChat.context = () => ({title, text, see}): what the
   agent is told is on screen. benchChat.open(on?) and benchChat.onchange(open) are there for the page. */
(() => {
  if (window.benchChat && window.benchChat.open) return;
  const BC = window.benchChat = Object.assign(window.benchChat || {}, {});
  const key = k => 'benchChat.' + k, get = k => { try { return localStorage.getItem(key(k)); } catch (e) { return null; } },
    set = (k, v) => { try { localStorage.setItem(key(k), v); } catch (e) {} };
  const css = document.createElement('style');
  css.textContent = `#bench-side{display:none;position:fixed;top:0;right:0;bottom:0;width:var(--bench-sw,420px);background:var(--card,#fff);border-left:.5px solid var(--cardb,#e3e7ec);z-index:40}
body.bench-side #bench-side{display:block}
body.bench-side{padding-right:var(--bench-sw,420px)}
#bench-side iframe{display:block;width:100%;height:100%;border:0}
#bench-sgrip{position:absolute;left:-4px;top:0;bottom:0;width:8px;cursor:col-resize;z-index:2}
body.bench-sdrag,body.bench-sdrag *{cursor:col-resize!important;user-select:none}
body.bench-sdrag #bench-side iframe{pointer-events:none}
[data-chat-toggle].on{background:var(--tint,#eef7f1)}
@media (max-width:820px){body.bench-side{padding-right:0;overflow:hidden}#bench-side{width:100%;z-index:60;border-left:0}#bench-sgrip{display:none}}`;
  document.head.appendChild(css);
  const side = document.createElement('aside'); side.id = 'bench-side'; side.setAttribute('aria-label', 'Chat');
  side.innerHTML = '<div id="bench-sgrip" title="Drag to resize"></div>';
  const width = w => { w = Math.max(300, Math.min(innerWidth - 320, w)); document.documentElement.style.setProperty('--bench-sw', w + 'px'); return w; };
  BC.open = on => {
    const b = document.body; if (on === undefined) on = !b.classList.contains('bench-side');
    if (on && !side.querySelector('iframe')) { const f = document.createElement('iframe'); f.src = '/chat'; f.title = 'Chat';
      f.setAttribute('allow', 'clipboard-read; clipboard-write; local-network-access'); side.appendChild(f); }
    b.classList.toggle('bench-side', on); set('open', on ? '1' : '0');
    document.querySelectorAll('[data-chat-toggle]').forEach(x => x.classList.toggle('on', on));
    if (on) setTimeout(() => { const f = side.querySelector('iframe'); if (f) f.focus(); }, 50);
    if (BC.onchange) BC.onchange(on);
  };
  BC.close = () => BC.open(false);
  const start = () => {
    document.body.appendChild(side);
    document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('[data-chat-toggle]'); if (t) { e.preventDefault(); BC.open(); } });
    addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'BracketRight') { e.preventDefault(); BC.open(); } });
    side.querySelector('#bench-sgrip').onmousedown = e => { e.preventDefault(); document.body.classList.add('bench-sdrag'); let w;
      const mv = x => { w = width(innerWidth - x.clientX); }, up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up);
        document.body.classList.remove('bench-sdrag'); if (w) set('w', w); dispatchEvent(new Event('resize')); };
      addEventListener('mousemove', mv); addEventListener('mouseup', up); };
    if (+get('w')) width(+get('w'));
    if (get('open') === '1' && innerWidth > 820) BC.open(true);
  };
  document.body ? start() : document.addEventListener('DOMContentLoaded', start);
})();
