---
name: app-ui
description: Adding a terminal, the agent chat (or any shared interface module) to a bench app — use core/ui, never build or copy one. Read before putting a terminal, shell, path drop or chat box into any web app on the bench, or changing how one behaves.
---

If `personal/overlays/app-ui.md` exists in this bench, read it first; where it differs from the steps below, it wins.

Every app on the bench shows the same terminal and the same chat, with the same behaviour. The
code lives once, in `core/ui/` (read `core/ui/README.md` and the module's
`README.md`). A behaviour change is made there, never in an app.

## Add the terminal to an app

1. Serve the module: `GET /term` → `core/ui/terminal/term.html`,
   `GET /xterm/<file>` → `core/ui/terminal/xterm/`, and
   `GET /core-ui/<module>/<file>` → `core/ui/<module>/<file>` (`.js`, `.css`
   only, one level deep). Point at `core/ui` from the app's own path; never copy
   the files.
2. Answer `GET /api/term/<sid>/<tid>` with `{id, title, convo, shell, urls}` and
   `GET /api/term-urls` with `{urls}`: the helper's addresses, local first.
3. Frame `/term?sid=…&tid=…` where the terminal shows.
4. Load `<script src="/core-ui/terminal/droppath.js"></script>` once in the
   page, so Shift+drop from Finder types paths into every text box.
5. Add the app's address to `BENCH_TERM_ORIGINS` in the helper's launchd plist
   and restart the helper (`launchctl kickstart -k gui/$(id -u)/<label>`). A
   restart ends open terminals; their Claude Code sessions resume on reopen.

## Add the chat to an app

1. In the app's server: put `core/ui/chat` on `sys.path`, `import relay`, and
   `app.include_router(relay.router(sid=<Bench job>, name=<app name>, agent=<default agent>, convo=<convo topic>,
   term=<Bench's address>))`. `main=` names the job's Main conversation when it is not `main`.
2. In the page: `<script src="/core-ui/chat/side.js"></script>` before `</body>`, and a button with
   `data-chat-toggle`. Set `window.benchChat = {context: () => ({title, text, see})}`: what the agent is told is on
   screen.
3. Add the app's address to `BENCH_TERM_ORIGINS` (as for the terminal) so Shift+drop works in the chat box.

## Change a behaviour

Edit the module in `core/ui/`, update the behaviour list in its `README.md`, then
check it in every app that uses it. `core/` is published to the
template: no personal names, hosts or paths (`core/bin/scan-personal.sh core`).
