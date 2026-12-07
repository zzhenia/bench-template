/* The agent chat of every bench app: the conversations Bench shows, from Bench's chat store, as a list
   (#ec-chats: Main, conversations, threads under what they grew from, terminals) over the picked one.
   It follows Bench's chat (tools/on-demand/study/static/index.html: chShell, chMsg, chFill, chSend, chQuote):
   same messages, input, keys and threads. Left out: pinning, Slack import, the job-wide "default agent" tick.
   A message goes to the agent at once; one sent while a reply is pending is handed to that run.
   The node is built once and moved into the panel after each render, so a half-typed message survives polls.

   The app relays /api/study-chat/* to Bench (core/ui/chat/relay.py). The page sets window.EC_HOST before
   this file loads (chat.html does it from its query string):
     sid          Bench job whose conversations show
     main         the Main conversation's id, or job_id => id
     all          list every conversation of the job (else only Main and those tagged with `tag`)
     tag          field a conversation started here carries the job id in (with newBody)
     legacy       extra terminals: [[id, title, isShell]], opened as legacySid/<job_id>[-sh]
     agent, name, convo, ava, mainTitle
     job()        {id, job_id, title} of what is open, or null
     newBody(mode, agent), context(), see(), empty(who), toggl()
   It needs esc(), toast() and LS {get, set} from the page. */
const ECH = window.EC_HOST || {};
const EC = { st: null, thr: true, list: null, att: [], edit: null, quote: null, sig: '', node: null, loading: false, skew: 0, tick: 0, err: '', rev: undefined, sprints: null };
const EC_ICON = {
  clip: '<path d="M20 11.5l-8 8a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10 17.5a2 2 0 0 1-3-3L14.5 7"/>',
  edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/>',
  trash: '<path d="M5 7h14"/><path d="M9 7V4h6v3"/><path d="M7 7l1 13h8l1-13"/>',
  ticket: '<path d="M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4z"/><path d="M10 6v12"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  quote: '<path d="M10 7H6a1 1 0 0 0-1 1v4h4v1a3 3 0 0 1-3 3"/><path d="M19 7h-4a1 1 0 0 0-1 1v4h4v1a3 3 0 0 1-3 3"/>',
  pdf: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M9.5 15h5"/>',
  chat: '<path d="M5 5h14v10H10l-5 4z"/>', term: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M7 10l3 2.5L7 15M12.5 15H17"/>', thread: '<path d="M6 4v8a4 4 0 0 0 4 4h8"/><path d="M14 12l4 4-4 4"/>',
  chevL: '<path d="M15 6l-6 6 6 6"/>', chevR: '<path d="M9 6l6 6-6 6"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
};
const ecIc = n => `<svg class="i" viewBox="0 0 24 24">${EC_ICON[n]}</svg>`;
const ecUrl = rest => '/api/study-chat/' + rest;
const ecJob = () => ECH.job ? ECH.job() : null;
// ── The job's list: Main, conversations and terminals started here, threads under what they grew from ──
const EC_SID = ECH.sid;
const ecMain = job => typeof ECH.main === 'function' ? ECH.main(job) : ECH.main || 'main';   // the job's Main conversation in Bench's store
const EC_LEGACY = ECH.legacy || [];   // terminals kept outside Bench's store
const ecThs = () => (EC.st || {}).threads || {};
const ecUp = t => t && (t.parent || (t.from || {}).thread);
function ecRoot(t) { const ths = ecThs(); for (let i = 0; t && ecUp(t) && i < 20; i++) t = ths[ecUp(t)]; return t; }
const ecMine = (t, job) => { const r = ecRoot(t); return !!r && (!!ECH.all || (!!ECH.tag && r[ECH.tag] === job) || r.id === ecMain(job)); };
const ecUnread = th => !!th && !!th.seen && th.msgs.some(m => m.role !== 'me' && !m.pending && !m.seed && (m.at || m.ts) > th.seen);
// The app's Main is "Main", unless the app picked another conversation as its Main (then the job's own Main is listed too): its name
const ecMainName = (t, job) => typeof ECH.main === 'string' && ECH.main !== 'main' && t.title ? t.title : 'Main';
const ecTitle = (t, job) => t.id === ecMain(job) ? ecMainName(t, job) : t.title || (t.term ? 'Terminal' : 'Chat');
function ecItems(p) {
  const job = p.job_id, main = ecMain(job), ths = ecThs();
  const mine = ((EC.st || {}).order || []).map(id => ths[id]).filter(t => t && t.id !== main && ecMine(t, job));
  const out = [], walk = (t, d) => { out.push({ id: t.id, title: ecTitle(t, job), d, kind: t.term ? (t.shell ? 'shell' : 'term') : d ? 'thread' : 'chat', th: t.msgs ? t : null });
    if (!t.term) mine.filter(k => ecUp(k) === t.id).forEach(k => walk(k, d + 1)); };
  walk(ths[main] || { id: main }, 0);
  mine.filter(t => !ecUp(t) && !t.term).forEach(t => walk(t, 0));
  EC_LEGACY.forEach(([id, title, sh]) => out.push({ id, title, d: 0, kind: sh ? 'shell' : 'term' }));
  mine.filter(t => !ecUp(t) && t.term).forEach(t => walk(t, 0));
  return out;
}
// What the panel shows for the job: kept per job in this browser; Main when the pick is gone
function ecSel(p) {
  p = p || ecJob(); if (!p) return '';
  const s = LS.get('ecSel.' + p.job_id, ''), t = ecThs()[s];
  if (EC_LEGACY.some(x => x[0] === s)) return s;
  if (t ? ecMine(t, p.job_id) : s && !EC.st) return s;
  return ecMain(p.job_id);
}
// The terminal picked, for shell.js (placeTerm): null when a conversation is picked
function ecSelTerm() {
  const p = ecJob(); if (!p) return null;
  const s = ecSel(p), L = EC_LEGACY.find(x => x[0] === s);
  if (L) { const tid = p.job_id + (L[2] ? '-sh' : ''); return { key: tid, sid: ECH.legacySid, tid, shell: L[2] }; }
  const t = ecThs()[s]; return t && t.term ? { key: EC_SID + ':' + t.id, sid: EC_SID, tid: t.id, shell: !!t.shell } : null;
}
const ecTid = p => { const s = ecSel(p); return s.startsWith('L:') || (ecThs()[s] || {}).term ? ecMain(p.job_id) : s; };
const ecThread = () => { const p = ecJob(); return p && EC.st ? EC.st.threads[ecTid(p)] : null; };
function ecPick(id) {
  const p = ecJob(); if (!p) return;
  LS.set('ecSel.' + p.job_id, id); EC.edit = null; EC.thr = true; ecQuote(null);
  if (typeof renderPanelTab === 'function') renderPanelTab(); else ecFill();
}
// "+" in the panel head: a new conversation, terminal or shell for this job (in Bench's store, so Bench lists it too)
async function ecNew(mode) {
  const p = ecJob(); if (!p) return;
  const body = ECH.newBody ? ECH.newBody(mode, (ecThread() || {}).agent || ECH.agent) : mode === 'chat' ? { agent: (ecThread() || {}).agent || ECH.agent } : { term: true, shell: mode === 'shell', convo: ECH.convo || '' };
  try { const r = await ecApi('thread', { method: 'POST', body: JSON.stringify(body) }); EC.st = r; ecPick(r.new); }
  catch (e) { toast('Not started: ' + e.message); }
}
function ecListFill() {
  const el = EC.list, p = ecJob(); if (!el) return;
  if (!p) { el.innerHTML = ''; return; }
  if (el.querySelector('input.ec-ren')) return;   // renaming: leave it alone
  const sel = ecSel(p), html = ecItems(p).map(i => { const busy = i.th && i.th.msgs.some(m => m.pending || m.state === 'queued'), un = i.id !== sel && ecUnread(i.th);
    return `<button class="ec-row ${i.id === sel ? 'on' : ''} ${un ? 'un' : ''}" data-ecpick="${esc(i.id)}" style="padding-left:${8 + i.d * 14}px" title="${esc(i.title)}${i.th && i.id !== ecMain(p.job_id) ? ' · double-click to rename' : ''}">${ecIc(i.kind === 'shell' ? 'term' : i.kind)}<span class="ec-rt">${esc(i.title)}</span>${busy ? '<span class="ec-busy">…</span>' : ''}${un ? '<span class="ec-dot"></span>' : ''}</button>`; }).join('');
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}
const ecName = a => ((EC.st || {}).agents || {})[a] || (a ? a[0].toUpperCase() + a.slice(1) : 'Agent');
const ecTime = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };

// Slack's :shortcodes: (Bench's table, copied whole); an unknown one stays as written
const EC_EMOJI = {"white_check_mark":"✅","books":"📚","repeat":"🔁","stethoscope":"🩺","memo":"📝","warning":"⚠️","raising_hand":"🙋","inbox_tray":"📥","eyes":"👀","bar_chart":"📊","shield":"🛡️","wastebasket":"🗑️","brain":"🧠","runner":"🏃","hourglass_flowing_sand":"⏳","hatching_chick":"🐣","mag":"🔍","no_entry_sign":"🚫","smile":"😄","outbox_tray":"📤","wink":"😉","tada":"🎉","headphones":"🎧","alarm_clock":"⏰","+1":"👍","art":"🎨","muscle":"💪","arrow_down":"⬇️","face_with_cowboy_hat":"🤠","wave":"👋","slightly_smiling_face":"🙂","red_circle":"🔴","checkered_flag":"🏁","email":"✉️","studio_microphone":"🎙️","exploding_head":"🤯","left_right_arrow":"↔️","cat":"🐱","parrot":"🦜","zipper_mouth_face":"🤐","lock":"🔒","robot_face":"🤖","ok_hand":"👌","money_with_wings":"💸","joy":"😂","rocket":"🚀","arrow_right":"➡️","speaking_head_in_silhouette":"🗣️","earth_americas":"🌎","round_pushpin":"📍","musical_note":"🎵","herb":"🌿","leaves":"🍃","dizzy":"💫","white_heart":"🤍","man-tipping-hand":"💁‍♂️","arrow_forward":"▶️","mailbox_with_mail":"📬","grey_question":"❔","card_index":"📇","person_in_lotus_position":"🧘","triangular_ruler":"📐","clapper":"🎬","hot_face":"🥵","gear":"⚙️","toolbox":"🧰","star2":"🌟","yellow_heart":"💛","laughing":"😆","church":"⛪","meat_on_bone":"🍖","cut_of_meat":"🥩","beer":"🍺","sparkle":"❇️","derelict_house_building":"🏚️","fast_forward":"⏩","grin":"😁","spiral_calendar_pad":"🗓️","hiking_boot":"🥾","heavy_dollar_sign":"💲","mag_right":"🔎","pensive":"😔","scream":"😱","hushed":"😯","white_frowning_face":"☹️","bikini":"👙","black_heart":"🖤","hospital":"🏥","point_down":"👇","tooth":"🦷","relaxed":"☺️","man-walking":"🚶‍♂️","woman-running":"🏃‍♀️","racehorse":"🐎","walking":"🚶","weight_lifter":"🏋️","chart_with_downwards_trend":"📉","floppy_disk":"💾","heart":"❤️","page_facing_up":"📄","sweat":"😓","star":"⭐","knife_fork_plate":"🍽️","raised_hands":"🙌","bell":"🔔","zap":"⚡","birthday":"🎂","us":"🇺🇸","shopping_trolley":"🛒","wrench":"🔧","octopus":"🐙","face_exhaling":"😮‍💨","pinched_fingers":"🤌","t-rex":"🦖","saluting_face":"🫡","sparkles":"✨","closed_book":"📕","drooling_face":"🤤","hearts":"♥️","clap":"👏","house":"🏠","dollar":"💵","airplane_departure":"🛫","date":"📅","arrow_up":"⬆️","handshake":"🤝","calendar":"📆","thumbsup":"👍","thumbsdown":"👎","-1":"👎","fire":"🔥","thinking_face":"🤔","pray":"🙏","100":"💯","x":"❌","heavy_check_mark":"✔️","bulb":"💡","link":"🔗","pushpin":"📌","chart_with_upwards_trend":"📈","hourglass":"⌛","construction":"🚧","rotating_light":"🚨","question":"❓","exclamation":"❗","point_right":"👉","clipboard":"📋","package":"📦","hammer_and_wrench":"🛠️","mega":"📣","speech_balloon":"💬","green_circle":"🟢","large_yellow_circle":"🟡","white_circle":"⚪","information_source":"ℹ️","soon":"🔜","dart":"🎯","movie_camera":"🎥","film_frames":"🎞️","pencil":"📝","pencil2":"✏️","mailbox":"📫","envelope":"✉️","money_bag":"💰","moneybag":"💰","clock1":"🕐","stopwatch":"⏱️","sunny":"☀️","coffee":"☕","computer":"💻","iphone":"📱","key":"🔑","bug":"🐛","test_tube":"🧪","sob":"😭","sweat_smile":"😅","heart_eyes":"😍","grimacing":"😬","upside_down_face":"🙃","shrug":"🤷","fox_face":"🦊","wolf":"🐺","cactus":"🌵"};
const ecEmoji = txt => (txt || '').replace(/(?<![\w/]):([a-z0-9_+\-]{2,32}):(?![\w/])/g, (m, n) => EC_EMOJI[n] || m);
const ecMd = t => { const h = (typeof marked !== 'undefined' && marked.parse) ? marked.parse(ecEmoji(t)) : esc(ecEmoji(t));
  return typeof DOMPurify !== 'undefined' ? DOMPurify.sanitize(h) : h; };

// Pictures: Bench's own (relay.py serves them at /chat-ava/<who>.png). ECH.avatars: who has one; ECH.emoji: who is drawn
// as an emoji instead; ECH.alias: a sender name that takes another agent's picture
const EC_AVA_DIR = ECH.ava || '/chat-ava/';
const ecAva = role => role === 'me' ? `<img class="ag-av me" src="${EC_AVA_DIR}me.png" alt="">`
  : (ECH.avatars || []).includes(role) ? `<img class="ag-av" src="${EC_AVA_DIR}${role}.png" alt="">` : `<span class="ag-av">${(ECH.emoji || {})[role] || '🤖'}</span>`;

async function ecApi(rest, opts = {}) {
  const r = await fetch(ecUrl(rest), { headers: { 'Content-Type': 'application/json' }, ...opts });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.detail || r.statusText);
  return j;
}
// What the agent is told the user has in front of them
function ecContext() {
  const p = ecJob(); if (!p) return {};
  if (ECH.context) return ECH.context();
  return { workspace: ECH.name || '', active: { title: p.title || ECH.name || '', path: '', url: '' }, open: [] };
}
function ecSet(r) { const k0 = JSON.stringify(ecSelTerm()); EC.st = r; EC.err = ''; EC.skew = (r.now || Date.now() / 1000) - Date.now() / 1000;
  if (JSON.stringify(ecSelTerm()) !== k0 && typeof renderPanelTab === 'function') renderPanelTab(); else ecFill(); }
async function ecLoad() {
  if (EC.loading) return; EC.loading = true;
  try { ecSet(await ecApi('')); } catch (e) { EC.err = e.message; ecFill(); }
  EC.loading = false;
}
// An answer nobody is waiting for shows within seconds: a cheap question every tick, the whole store only when it changed
async function ecRev() {
  if (EC.loading || EC.revBusy) return; EC.revBusy = true;
  try { const r = await ecApi('rev'); if (EC.rev !== undefined && EC.rev !== r.rev) ecLoad(); EC.rev = r.rev; } catch (e) {}
  EC.revBusy = false;
}
const ecBusy = () => { const th = ecThread(); return !!th && th.msgs.some(m => m.pending || m.state === 'queued'); };

function ecBuild() {
  const d = document.createElement('div');
  d.className = 'agent'; d.id = 'ec-chat';
  d.innerHTML = `<div class="ag-abar"><button class="ag-abtn ag-back" data-aback hidden title="Back to the conversation this thread grew from">${ecIc('chevL')}<span></span></button><select class="ag-agent" title="Who answers in this conversation"></select><span class="ag-ttl"></span>
      <span class="ag-days"><button class="ag-abtn ag-ic" data-aday="-1" title="Previous day">${ecIc('chevL')}</button><button class="ag-abtn" data-aday="0" title="Jump to today's messages">Today</button><button class="ag-abtn ag-ic" data-aday="1" title="Next day">${ecIc('chevR')}</button></span></div>
    <div class="ag-alist"></div>
    <div class="ag-ain"><div class="ag-asee"></div><div class="ag-att"></div>
      <div class="ag-opt ag-jira" hidden><span>Jira ticket: your message is the brief</span><label>Sprint <select class="ag-sprint"></select></label><label>Points <input class="ag-pts" type="number" min="0" step="0.5" value="2"></label></div>
      <div class="ag-quote" hidden><span class="ag-qb"><b class="ag-qs"></b><span class="ag-qx"></span></span><button class="ag-qc" data-aqx title="Remove the quote">${ecIc('x')}</button></div>
      <textarea class="ag-text" rows="2"></textarea>
      <div class="ag-arow"><button class="ag-abtn ag-ic" data-aclip title="Attach images, or a PDF or EPUB (sent at once; or paste / drop them here)">${ecIc('clip')}</button>
        <input type="file" class="ag-file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,.pdf,application/epub+zip,.epub" multiple hidden>
        <button class="ag-abtn ag-ic" data-ajira title="Jira ticket: switch on, then send the brief; the agent opens the ticket">${ecIc('ticket')}</button>
        <button class="ag-abtn ag-ic on" data-athrmode hidden>${ecIc('thread')}</button>
        <button class="ag-abtn ag-ic" data-atoggl title="Toggl: start a time entry now, named after this job">${ecIc('clock')}</button>
        <span class="ag-sp"></span><button class="ag-abtn send" data-asend>Send</button></div></div>`;
  return d;
}
// Called by shell.js after each render: put the chat into the panel's Chat pane
function ecMount(pane) {
  if (!pane) return;
  if (!EC.list) { EC.list = document.createElement('div'); EC.list.id = 'ec-chats'; }
  if (pane.firstChild !== EC.list) pane.insertBefore(EC.list, pane.firstChild);
  if (!EC.node) EC.node = ecBuild();
  if (EC.node.parentElement !== pane) { pane.appendChild(EC.node);   // a moved list comes back scrolled to its top: put it at the end again
    const l = EC.node.querySelector('.ag-alist'); if (l) { l._up = false; l.scrollTop = l.scrollHeight; requestAnimationFrame(() => { l._up = false; l.scrollTop = l.scrollHeight; }); } }
  ecFill();
}

// A quote sits in front of the message text as "> " lines (the server puts it there); the bubble shows it once, as the quote block
const ecQpre = q => q.text.split('\n').filter(l => l.trim()).map(l => '> ' + l).join('\n') + '\n\n';
const ecUnq = m => m.quote && m.text.startsWith(ecQpre(m.quote)) ? m.text.slice(ecQpre(m.quote).length) : m.text;
// The quote bar over the input: what the next message answers; × takes it away
function ecQuote(q) {
  EC.quote = q || null;
  const box = EC.node, bar = box && box.querySelector('.ag-quote'); if (!bar) return;
  bar.hidden = !q; bar.querySelector('.ag-qs').textContent = q ? q.src || '' : ''; bar.querySelector('.ag-qx').textContent = q ? q.text : '';
  if (q) box.querySelector('.ag-text').focus();
}
// Who wrote an agent message, read from its header (for the quote's source line)
const ecQSrc = am => { const h = am && am.querySelector('.ag-ah'); return h ? (h.textContent.split(' · ').find(x => x.trim()) || '').replace(/^📝\s*/, '').trim() : ''; };

// One message, as Bench draws it: mine on the right (bubble, then "on <what was open> · time" and my picture),
// an agent's on the left (picture · name · time, then the text with no bubble)
function ecMsg(th, m) {
  const when = `<span class="ag-when">${ecTime(m.ts)}</span>`;
  if (m.role === 'me' && m.kind === 'slack') return `<div class="ag-am me slack"><div class="ag-ab">${esc(ecEmoji(m.text))}</div><div class="ag-aw">Slack${m.slack ? ' · #' + esc(m.slack) : ''}${m.reply ? ' · in a thread' : ''} · ${when}</div></div>`;
  if (m.role === 'me') {
    const imgs = ((m.images || []).length ? `<div class="ag-aimgs">${m.images.map(n => `<a href="${ecUrl('img/' + n)}" target="_blank" rel="noopener"><img src="${ecUrl('img/' + n)}" alt="" loading="lazy"></a>`).join('')}</div>` : '') +
      ((m.files || []).length ? `<div class="ag-afiles">${m.files.map(n => `<span title="${esc(n.split('/').pop())}">${ecIc('pdf')}<em>${esc(n.split('/').pop())}</em></span>`).join('')}</div>` : '');
    const body = EC.edit === m.id ? `<textarea class="ag-edit" rows="3">${esc(m.text)}</textarea><div class="ag-arow"><button class="ag-abtn" data-aeditcancel>Cancel</button><button class="ag-abtn send" data-aeditsave="${m.id}">Save</button></div>`
      : m.text && m.text !== '(image)' && m.text !== '(file)' ? `<div class="ag-ab">${m.quote ? `<span class="ag-q">${m.quote.src ? `<b>${esc(m.quote.src)}</b>` : ''}${esc(m.quote.text)}</span>` : ''}${esc(ecUnq(m))}</div>` : '';
    // Its answer went to a thread: the link opens it in the panel
    const T = m.thr && EC.st.threads[m.thr], tr = T ? T.msgs.filter(x => x.role !== 'me' && !x.pending) : [], tl = tr[tr.length - 1];
    const thr = T ? `<button class="ag-nrep" data-aopenthr="${m.thr}" title="Open the thread">${T.msgs.some(x => x.pending || x.state === 'queued') ? esc(ecName(T.agent)) + ' is answering…' : tr.length ? `${tr.length} ${tr.length === 1 ? 'reply' : 'replies'} · ${ecTime(tl.ts)}${T.seen && String(tl.at || tl.ts) > T.seen ? ' · <span class="new">new</span>' : ''}` : 'Open the thread'}</button>` : '';
    const st = m.state === 'queued' ? `<span class="ag-st q" data-due="${m.due}" title="Not read yet: edit or delete it, or add another message; one answer covers them all"></span>` : '';
    return `<div class="ag-am me">${imgs}${body}<div class="ag-aw"><span class="ag-awt">${m.jira ? `<span class="ag-chip">Jira ticket · ${esc(m.jira.sprint_name || 'no sprint')} · ${m.jira.points} pt</span>` : ''}${m.edited ? 'edited · ' : ''}${m.active ? `on ${esc(m.active)} · ` : ''}${when} ${st}</span>${ecAva('me')}</div>
      ${m.thr ? thr : `<div class="ag-acts"><button class="ag-mic" data-amedit="${m.id}" title="Edit">${ecIc('edit')}</button><button class="ag-mic" data-amdel="${m.id}" title="Delete">${ecIc('trash')}</button></div>`}</div>`;
  }
  const name = m.name || ecName(m.role), alias = (ECH.alias || {})[m.name];   // an old sender name keeps its name, with its agent's picture
  return `<div class="ag-am ag ${m.error ? 'err' : ''} ${m.seed ? 'seed' : ''} ${m.kind || ''}"><div class="ag-ah">${ecAva(alias || m.role)}${m.seed ? 'From this reply · ' : ''}${m.kind === 'note' ? '📝 ' : ''}${esc(name)}${m.slack ? ' · #' + esc(m.slack) : ''}${m.reply ? ' · in a thread' : ''} · ${when}</div>
    <div class="ag-ab">${m.pending ? `<span class="ag-dots">${esc(name)} ${m.kind === 'note' ? 'is writing the note' : m.steer ? 'has your follow-up and is still working' : 'is answering'}…</span>` : ecMd(m.text)}</div>
    ${!m.pending && !m.seed && !m.error ? `<div class="ag-acts">${(T => T ? `<button class="ag-nrep" data-aopenthr="${T.id}" title="Open the thread">${T.msgs.filter(x => x.role === 'me').length} in a thread</button>` : '')(Object.values(ecThs()).find(t => (t.from || {}).msg === m.id))}<button class="ag-mic" data-athr="${m.id}" title="Continue this reply in its own thread">${ecIc('thread')}</button><button class="ag-mic" data-acite title="Quote: highlight part of this message (or none, for all of it), then click; it sits above your next message">${ecIc('quote')}</button></div>` : ''}</div>`;
}

// Day lines: one where the day changes, sticking to the top while its messages scroll; the bar's buttons step between them
const ecDay = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const ecDayName = d => { const t = ecDay(Date.now()), y = ecDay(Date.now() - 864e5), dt = new Date(d + 'T12:00:00');
  return (d === t ? 'Today · ' : d === y ? 'Yesterday · ' : '') + dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(dt.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
function ecJumpDay(dir) {
  const list = EC.node.querySelector('.ag-alist'), days = [...list.querySelectorAll('.ag-day')];
  const top = el => (el.nextElementSibling || el).offsetTop - list.offsetTop - el.offsetHeight - 10;  // by the message under it: a stuck line reports where it is stuck
  const to = dir === 0 ? days.find(el => el.classList.contains('today'))
    : dir < 0 ? days.filter(el => top(el) < list.scrollTop - 12).pop() : days.find(el => top(el) > list.scrollTop + 12);
  if (dir === 0 && !to) toast('Nothing from today here yet');
  list._up = !!to; list.scrollTop = to ? top(to) : list.scrollHeight;
}
// The conversation opens at its end and stays there while messages (and their pictures) arrive,
// unless the user has scrolled up to read. Showing again after being hidden puts it back at the end.
function ecStick(list) {
  if (list._ro) return;
  const end = () => { if (!list._up) list.scrollTop = list.scrollHeight; };
  list._h = list.clientHeight;
  list.addEventListener('scroll', () => { if (list.clientHeight && list._h) list._up = list.scrollHeight - list.scrollTop - list.clientHeight > 80; });
  list.addEventListener('load', end, true);
  list._ro = new ResizeObserver(() => { const h = list.clientHeight; if (h && !list._h) list._up = false; list._h = h; end(); });
  list._ro.observe(list);
}
// A message still held back counts down to when the agent gets it
function ecDue() { const now = Date.now() / 1000 + EC.skew; document.querySelectorAll('#ec-chat .ag-st[data-due]').forEach(el => { el.textContent = '⏳ ' + Math.max(0, Math.ceil(+el.dataset.due - now)) + ' s'; }); }
function ecSee(th) { const el = EC.node && EC.node.querySelector('.ag-asee'), p = ecJob(); if (!el) return; const see = ecContext();
  const who = ecName((th || ecThread() || {}).agent || ECH.agent);
  el.textContent = !p ? '' : `${who} sees: ${ECH.see ? ECH.see() : see.active.title}`; }

function ecFill() {
  ecListFill();
  const box = EC.node; if (!box || !box.isConnected) return;
  setTimeout(ecSeenIfShown, 0);
  const p = ecJob(), list = box.querySelector('.ag-alist');
  const th = ecThread() || { id: p ? ecTid(p) : '', agent: ECH.agent, msgs: [] }, who = ecName(th.agent), up = EC.st && ecThs()[ecUp(th)];
  box.querySelector('.ag-ttl').textContent = !p ? '' : th.id === ecMain(p.job_id) ? (ECH.mainTitle ? ECH.mainTitle(ecMainName(th, p.job_id)) : `${p.job_id} · Main · also in Bench`) : ecTitle(th, p.job_id);
  const bk = box.querySelector('.ag-back'); bk.hidden = !up; if (up) bk.querySelector('span').textContent = ecTitle(up, p.job_id);
  const tm = box.querySelector('[data-athrmode]'); tm.hidden = !!ecUp(th); ecThrMode(EC.thr);
  box.querySelector('.ag-text').placeholder = `Message ${who}… (↩ sends · ⇧↩ new line · paste or drop images, PDF, EPUB)`;
  ecSee(th);
  if (!p) { list.innerHTML = '<div class="f-empty">Open a job to talk to an agent about it.</div>'; EC.sig = ''; return; }
  if (!EC.st) { list.innerHTML = `<div class="f-empty">${EC.err ? 'Chat not reachable: ' + esc(EC.err) : 'Loading…'}</div>`; EC.sig = ''; if (!EC.err) ecLoad(); return; }
  // Who answers: redrawn only when it changed, so an open dropdown is not shut by a poll
  const sel = box.querySelector('.ag-agent');
  if (sel.dataset.cur !== th.agent) { sel.innerHTML = Object.entries(EC.st.agents || {}).map(([k, n]) => `<option value="${k}" ${k === th.agent ? 'selected' : ''}>${esc(n)}</option>`).join(''); sel.dataset.cur = th.agent; }
  const msgs = th.msgs.filter(m => !m.drop);   // a reply thrown away because its message was deleted
  const sig = p.job_id + ':' + th.id + '|' + JSON.stringify(msgs) + '|' + msgs.filter(m => m.thr && EC.st.threads[m.thr]).map(m => { const T = EC.st.threads[m.thr], l = T.msgs[T.msgs.length - 1] || {}; return T.msgs.length + (l.pending ? 'p' : '') + (l.state || ''); }).join(',') + '|' + Object.values(ecThs()).filter(t => (t.from || {}).thread === th.id).map(t => t.msgs.length).join(',') + '|' + (EC.edit || '');
  if (EC.sig === sig && list.childElementCount) return;
  if (document.activeElement?.classList.contains('ag-edit') && box.contains(document.activeElement) && sig.endsWith('|' + EC.edit)) return;  // typing an edit: leave it alone
  const jobChanged = EC.sig.split('|')[0] !== p.job_id;
  EC.sig = sig;
  const tail = msgs.length + '|' + ((msgs[msgs.length - 1] || {}).ts || '');   // a new message brings the chat back to its end, even after scrolling up to read
  ecStick(list); if (jobChanged || list._tail !== tail) list._up = false; list._tail = tail;
  const stick = !list._up;
  let day = '';
  list.innerHTML = msgs.map(m => { const d = m.seed ? '' : ecDay(m.ts), sep = d && d !== day ? `<div class="ag-day ${d === ecDay(Date.now()) ? 'today' : ''}" data-day="${d}"><span>${ecDayName(d)}</span></div>` : ''; if (d) day = d; return sep + ecMsg(th, m); }).join('')
    || `<div class="f-empty">${ECH.empty ? esc(ECH.empty(who)) : `Ask ${esc(who)} about job ${esc(p.job_id)}.`} ${th.id === ecMain(p.job_id) ? 'This conversation is the job\'s chat in Bench too.' : 'Bench lists this conversation too.'}</div>`;
  if (stick) list.scrollTop = list.scrollHeight;
  ecDue();
}
// The job's chat on screen: Bench marks it read, and the rail's green dot goes
function ecSeenIfShown() {
  const p = ecJob(), box = EC.node;
  if (!p || !EC.st || document.hidden || !box || !box.isConnected || !box.offsetParent || EC.seenBusy) return;
  const th = ecThread(), tid = ecTid(p), left = ecItems(p).some(i => i.th && i.id !== tid && ecUnread(i.th));
  if (typeof EVA_UN !== 'undefined' && EVA_UN.has(p.job_id) && !left) { EVA_UN.delete(p.job_id); if (typeof renderRail === 'function') renderRail(); }
  if (!th || !ecUnread(th)) return;
  EC.seenBusy = true;
  ecApi(tid + '/seen', { method: 'POST' }).then(ecSet).catch(() => {}).finally(() => { EC.seenBusy = false; });
}
// Poll: the whole store every 1.5 s while anything is queued or pending and every 15 s otherwise; in between, only "did it change"
setInterval(() => {
  if (document.hidden || !EC.list || !EC.list.isConnected || !EC.list.offsetParent) return;
  EC.tick++; if (ecBusy() || EC.tick % 10 === 0) ecLoad(); else ecRev();
  ecSee();
}, 1500);
setInterval(ecDue, 1000);

// Attachments for the next message: pasted, dropped or picked; uploaded to the box at once, sent as names the agent opens
function ecAttFill() { const b = EC.node; if (!b) return;
  b.querySelector('.ag-att').innerHTML = EC.att.map((a, i) => `<div class="th ${a.name ? '' : 'up'} ${a.doc ? 'doc' : ''}" title="${a.name ? 'Goes with your next message' : 'Uploading…'}">${a.doc ? ecIc('pdf') + `<em>${esc(a.doc)}</em>` : `<img src="${a.url}" alt="">`}<button data-aunatt="${i}" title="Remove">×</button></div>`).join(''); }
// A PDF or EPUB: uploaded and sent at once, with whatever is typed in the box as the instruction (nothing typed = add it to REF)
const ecIsDoc = f => /\.(pdf|epub)$/i.test(f.name || '') || /^application\/(pdf|epub\+zip)$/.test(f.type);
async function ecUpload(rest, f, type) {
  const r = await fetch(ecUrl(rest), { method: 'POST', body: f, headers: { 'Content-Type': type } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail
    || (r.status >= 502 ? `the app is restarting or unreachable (${r.status}); try again in a minute` : `error ${r.status}`));
  return (await r.json()).name;
}
async function ecAttachDocs(docs) {
  const mine = [];
  for (const f of docs) {
    const a = { doc: f.name || 'file' }; EC.att.push(a); mine.push(a); ecAttFill();
    try { a.name = await ecUpload('file?name=' + encodeURIComponent(f.name || ''), f, f.type || 'application/octet-stream'); }
    catch (e) { EC.att = EC.att.filter(x => x !== a); toast(`${f.name} not attached: ${e.message}`); }
    ecAttFill();
  }
  if (mine.some(a => a.name) && !EC.att.some(a => !a.name)) ecSend();
}
async function ecAttach(files) {
  const docs = [...files].filter(ecIsDoc); if (docs.length) ecAttachDocs(docs);
  const imgs = [...files].filter(f => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
  if (!imgs.length) { if (files.length && !docs.length) toast('Images, PDF or EPUB only'); return; }
  for (const f of imgs) {
    const a = { url: URL.createObjectURL(f) }; EC.att.push(a); ecAttFill();
    try { a.name = await ecUpload('img', f, f.type); }
    catch (e) { EC.att = EC.att.filter(x => x !== a); toast('Image not attached: ' + e.message); }
    ecAttFill();
  }
}
// The input grows with its text (the CSS gives it two lines at least, half the window at most, then it scrolls)
function ecGrow(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; }

async function ecSend() {
  const p = ecJob(); if (!p) return;
  const box = EC.node, ta = box.querySelector('.ag-text'), text = ta.value.trim(), q = EC.quote;
  if (EC.att.some(a => !a.name)) { toast('Still uploading'); return; }
  if (!text && !EC.att.length) { if (q) toast('Type your answer to the quote first'); return; }
  const body = { text, images: EC.att.filter(a => !a.doc).map(a => a.name), files: EC.att.filter(a => a.doc).map(a => a.name), context: ecContext() };
  if (q) body.quote = q;
  if (!box.querySelector('[data-athrmode]').hidden && EC.thr) body.thread = true;
  if (!text && q) { toast('Type your answer to the quote first'); return; }
  if (box.querySelector('[data-ajira]').classList.contains('on')) { const sp = box.querySelector('.ag-sprint');
    if (!text) { toast('Type what the ticket is about first'); return; }
    body.jira = { sprint: +sp.value || null, sprint_name: sp.selectedOptions[0] ? sp.selectedOptions[0].dataset.name : '', points: +box.querySelector('.ag-pts').value || 0 }; }
  ta.value = ''; ecGrow(ta);
  try { const r = await ecApi(ecTid(p) + '/send', { method: 'POST', body: JSON.stringify(body) });
    EC.att = []; ecAttFill(); if (body.jira) ecJira(false); ecQuote(null); EC.thr = true; ecSet(r);
    if (r.new) ecPick(r.new);
    const l = box.querySelector('.ag-alist'); l._up = false; l.scrollTop = l.scrollHeight; }
  catch (e) { toast('Not sent: ' + e.message); if (!ta.value) { ta.value = text; ecGrow(ta); } }
}
// The Jira switch: lit = the next message is the brief of a new ticket. Sprints come from this app's own /api/jira/sprints;
// offered as in Bench: the next sprint first (the default), then the current one, then later ones, then the backlog.
async function ecJira(on) {
  const box = EC.node; if (!box) return;
  box.querySelector('[data-ajira]').classList.toggle('on', on); box.querySelector('.ag-jira').hidden = !on; if (!on) return;
  box.querySelector('.ag-pts').value = 2; const sp = box.querySelector('.ag-sprint');
  if (!EC.sprints) {
    sp.innerHTML = '<option value="">loading…</option>';
    try { const r = await fetch('/api/jira/sprints'); if (!r.ok) throw new Error(r.statusText);
      const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
      const when = s => { const m = /^(\w+) (\d{4})-(\d+)/.exec(s.name || ''); return m ? [+m[2], Math.max(0, months.indexOf(m[1].toLowerCase())), +m[3]] : [9999, 0, 0]; };  // "December 2026-1"
      const all = (await r.json()).sprints || [], act = all.filter(s => s.state === 'active');
      const fut = all.filter(s => s.state === 'future').sort((a, b) => { const x = when(a), y = when(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
      EC.sprints = [...fut.slice(0, 1), ...act, ...fut.slice(1)]; }
    catch (e) { sp.innerHTML = '<option value="">no sprint (Jira did not answer)</option>'; return; }
  }
  sp.innerHTML = EC.sprints.map((s, i) => `<option value="${s.id}" data-name="${esc(s.name)}" ${i === 0 ? 'selected' : ''}>${i === 0 && s.state === 'future' ? 'Next: ' : s.state === 'active' ? 'Current: ' : ''}${esc(s.name)}</option>`).join('') + '<option value="" data-name="">No sprint (backlog)</option>';
}
// The clock: starts a Toggl entry at once, no questions, named after the open job (the app's own, or Bench's for the job)
async function ecToggl() {
  const p = ecJob(); if (!p) return;
  if (ECH.toggl) return ECH.toggl();
  try { const r = await fetch('/api/chat-toggl', { method: 'POST' }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || r.statusText);
    toast('Toggl started: ' + (j.started || j.description || '')); }
  catch (e) { toast('Toggl not started: ' + e.message); }
}
// Thread switch, as Bench's: lit = the answer opens in a thread of its own (the conversation keeps the message and a link)
function ecThrMode(on) { EC.thr = on; const b = EC.node && EC.node.querySelector('[data-athrmode]'); if (!b) return; b.classList.toggle('on', on);
  b.title = on ? 'The answer opens in its own thread. Click to keep this message and its answer in this conversation instead' : 'This message and its answer stay in this conversation. Click to send the answer to its own thread again'; }
async function ecPut(path, opts) { const p = ecJob(); if (!p) return false;
  try { ecSet(await ecApi(ecTid(p) + path, opts)); return true; } catch (e) { toast(e.message); return false; } }

/* Highlight text in an agent's message: a "Quote" button appears by it and puts the text above the next message.
   (Bench also quotes from notes and Google Docs in its panes; here only from the chat itself.) */
const ECQ = document.createElement('button'); ECQ.id = 'ec-qbtn'; ECQ.type = 'button'; ECQ.innerHTML = ecIc('quote') + 'Quote'; document.body.appendChild(ECQ);
function ecQHost() {
  const sel = getSelection(); if (!sel.rangeCount || sel.isCollapsed || !sel.toString().trim()) return null;
  const n = sel.getRangeAt(0).commonAncestorContainer, el = n.nodeType === 1 ? n : n.parentElement;
  const ab = el && el.closest('#ec-chat .ag-am.ag .ag-ab'); return ab ? ab.closest('.ag-am') : null;
}
function ecQShow() {
  if (!ecQHost()) { ECQ.style.display = 'none'; return; }
  const r = getSelection().getRangeAt(0).getBoundingClientRect(); if (!r.width && !r.height) { ECQ.style.display = 'none'; return; }
  ECQ.style.display = 'inline-flex';
  ECQ.style.left = Math.max(6, Math.min(innerWidth - 90, r.right - 40)) + 'px'; ECQ.style.top = (r.bottom + 30 > innerHeight ? r.top - 30 : r.bottom + 6) + 'px';
}
document.addEventListener('mouseup', () => setTimeout(ecQShow, 0));
document.addEventListener('keyup', e => { if (e.shiftKey || e.key === 'Shift') ecQShow(); });
document.addEventListener('selectionchange', () => { if (ECQ.style.display !== 'none' && !ecQHost()) ECQ.style.display = 'none'; });
document.addEventListener('scroll', () => { ECQ.style.display = 'none'; }, true);
ECQ.addEventListener('mousedown', e => e.preventDefault());   // keep the highlight while the button is pressed
ECQ.addEventListener('click', () => { const am = ecQHost(); ECQ.style.display = 'none'; if (!am) return;
  ecQuote({ text: getSelection().toString().trim().slice(0, 4000), src: ecQSrc(am) }); getSelection().removeAllRanges(); });
document.addEventListener('mousedown', e => { if (e.target.closest && e.target.closest('#ec-chat [data-acite]')) e.preventDefault(); });

document.addEventListener('click', e => { const r = e.target.closest && e.target.closest('#ec-chats [data-ecpick]'); if (r && e.detail < 2) ecPick(r.dataset.ecpick); });
// Double-click a conversation, thread or terminal (not Main, not the first terminal and shell): rename it
document.addEventListener('dblclick', e => {
  const r = e.target.closest && e.target.closest('#ec-chats [data-ecpick]'), p = ecJob(); if (!r || !p) return;
  const t = ecThs()[r.dataset.ecpick]; if (!t || t.id === ecMain(p.job_id)) return;
  const sp = r.querySelector('.ec-rt'), inp = document.createElement('input'); inp.className = 'ec-ren'; inp.value = ecTitle(t, p.job_id);
  sp.replaceWith(inp); inp.focus(); inp.select();
  let done = false; const fin = async save => { if (done) return; done = true; const v = inp.value.trim();
    if (save && v && v !== t.title) { try { EC.st = await ecApi(t.id, { method: 'PUT', body: JSON.stringify({ title: v }) }); } catch (er) { toast(er.message); } }
    inp.remove(); EC.list._html = ''; ecListFill(); };
  inp.addEventListener('keydown', k => { if (k.key === 'Enter') fin(true); else if (k.key === 'Escape') fin(false); k.stopPropagation(); });
  inp.addEventListener('blur', () => fin(true));
});
document.addEventListener('click', async e => {
  const t = e.target; if (!t.closest || !t.closest('#ec-chat')) return;
  const on = s => t.closest(s), box = EC.node;
  // A link in a message opens in a new browser tab (Bench opens it as a tab in its other pane; there are no such panes here)
  const a = on('.ag-ab a[href]');
  if (a && /^https?:/i.test(a.getAttribute('href')) && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); return; }
  if (on('[data-asend]')) ecSend();
  else if (on('[data-aclip]')) box.querySelector('.ag-file').click();
  else if (on('[data-aunatt]')) { EC.att.splice(+on('[data-aunatt]').dataset.aunatt, 1); ecAttFill(); }
  else if (on('[data-ajira]')) ecJira(!on('[data-ajira]').classList.contains('on'));
  else if (on('[data-atoggl]')) ecToggl();
  else if (on('[data-amedit]')) { EC.edit = on('[data-amedit]').dataset.amedit; ecFill(); const ta = box.querySelector('.ag-edit'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
  else if (on('[data-aeditcancel]')) { EC.edit = null; ecFill(); }
  else if (on('[data-aeditsave]')) { const v = box.querySelector('.ag-edit').value.trim(), mid = on('[data-aeditsave]').dataset.aeditsave; if (!v) return; EC.edit = null; if (!await ecPut('/msg/' + mid, { method: 'PUT', body: JSON.stringify({ text: v }) })) ecFill(); }
  else if (on('[data-amdel]')) { if (EC.edit === on('[data-amdel]').dataset.amdel) EC.edit = null; await ecPut('/msg/' + on('[data-amdel]').dataset.amdel, { method: 'DELETE' }); }
  else if (on('[data-aday]')) ecJumpDay(+on('[data-aday]').dataset.aday);
  else if (on('[data-acite]')) { const am = on('[data-acite]').closest('.ag-am'), ab = am.querySelector('.ag-ab'), sel = getSelection(), txt = sel.rangeCount && sel.getRangeAt(0).intersectsNode(ab) ? sel.toString().trim() : '';
    ecQuote({ text: (txt || ab.innerText.trim()).slice(0, 4000), src: ecQSrc(am) }); sel.removeAllRanges(); }
  else if (on('[data-aqx]')) ecQuote(null);
  else if (on('[data-athrmode]')) ecThrMode(!EC.thr);
  else if (on('[data-aopenthr]')) ecPick(on('[data-aopenthr]').dataset.aopenthr);
  else if (on('[data-aback]')) { const th = ecThread(); if (th && ecUp(th)) ecPick(ecUp(th)); }
  else if (on('[data-athr]')) { const th = ecThread(); if (!th) return;
    try { const r = await ecApi('thread', { method: 'POST', body: JSON.stringify({ from_thread: th.id, msg_id: on('[data-athr]').dataset.athr }) }); EC.st = r; ecPick(r.new); }
    catch (er) { toast(er.message); } }
});
document.addEventListener('change', async e => {
  if (!e.target.closest || !e.target.closest('#ec-chat')) return;
  if (e.target.classList.contains('ag-file')) { ecAttach(e.target.files); e.target.value = ''; }
  // Who answers from now on: the conversation is made by this if nothing was sent in it yet
  else if (e.target.classList.contains('ag-agent')) { if (!await ecPut('', { method: 'PUT', body: JSON.stringify({ agent: e.target.value }) })) { e.target.dataset.cur = ''; ecFill(); } }
});
document.addEventListener('input', e => { if (e.target.classList?.contains('ag-text') && e.target.closest('#ec-chat')) ecGrow(e.target); });
document.addEventListener('keydown', e => {
  if (!e.target.closest || !e.target.closest('#ec-chat')) return;
  // As in Bench: Enter sends (⌘↩ too), Shift+Enter is a new line; ⌘↩ saves an edit, Esc leaves it
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.classList.contains('ag-text')) { e.preventDefault(); e.stopPropagation(); ecSend(); }
  else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { const c = e.target.classList;
    if (c.contains('ag-text')) { e.preventDefault(); e.stopPropagation(); ecSend(); }
    else if (c.contains('ag-edit')) { e.preventDefault(); e.stopPropagation(); EC.node.querySelector('[data-aeditsave]').click(); } }
  else if (e.key === 'Escape' && e.target.classList.contains('ag-edit')) { EC.edit = null; ecFill(); }
}, true);
document.addEventListener('paste', e => { if (!e.target.classList?.contains('ag-text') || !e.target.closest('#ec-chat')) return;
  const fs = [...(e.clipboardData?.items || [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter(Boolean);
  if (fs.length) { e.preventDefault(); ecAttach(fs); } }, true);
document.addEventListener('dragover', e => { if (!e.target.closest?.('#ec-chat') || ![...(e.dataTransfer?.items || [])].some(i => i.kind === 'file')) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; EC.node.querySelector('.ag-ain').classList.add('drop'); });
['dragleave', 'drop'].forEach(k => document.addEventListener(k, e => { const inside = e.target.closest?.('#ec-chat');
  document.querySelectorAll('#ec-chat .ag-ain.drop').forEach(x => x.classList.remove('drop'));
  if (k === 'drop' && inside && e.dataTransfer?.files?.length) { e.preventDefault(); e.stopPropagation(); ecAttach(e.dataTransfer.files); } }));
