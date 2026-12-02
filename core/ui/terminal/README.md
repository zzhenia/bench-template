# Terminal

One terminal for every bench app. Every app that shows a terminal frames
`term.html`; none builds its own.

## Behaviour

- Claude Code in the bench folder, or a plain shell (`shell=1`). Claude Code
  gets `>>convo ` typed into its input, never sent.
- The shell lives on the Mac (`helper.py`), never on a server. Closing the tab
  only detaches; reopening shows the same screen; after a helper restart the
  same Claude Code session resumes.
- Drag files or folders from Finder onto the terminal (Shift optional): their
  full, shell-quoted paths are typed in.
- Shift+drag from Finder into any text box of the app (a chat's message box
  included): the same paths are typed at the caret (`droppath.js`). A drop
  without Shift keeps the box's own meaning (attach).
- Links open in the app's pane (`benchOpen` message to the parent), else a new
  browser tab. Light and dark follow the app.
- Keys typed while reconnecting are sent once it is back.

## Parts

- `term.html` — the tab. Query: `sid`, `tid`. Asks the app
  `GET /api/term/<sid>/<tid>` for `{id, convo, shell, urls}`.
- `xterm/` — xterm.js 6.0.0 with the fit and web-links addons.
- `droppath.js` — Shift+drop paths; asks the app `GET /api/term-urls`.
- `helper.py` — Mac helper, standard library only, port 8766
  (`BENCH_TERM_PORT`). `/pty` (WebSocket), `/search?q=`, `/paths?items=`.
  Pages allowed: `BENCH_TERM_ORIGINS`; addresses refused: `BENCH_TERM_DENY`.
  Both are set in the bench's launchd plist (`config/launchd/`).
