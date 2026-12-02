# core/ui

Interface modules every bench app shares. An app loads them from here; it never
keeps its own copy. A change made here reaches every app on the next deploy,
and every bench through the template.

- `terminal/` — the terminal tab (xterm.js) and the Mac helper that holds its
  shells; `droppath.js` gives every text box Shift+drop-a-path.
- `chat/` — the agent chat sidebar (the conversations of one Bench job) and its relay to Bench.

An app serves a module with two routes: `/core-ui/<module>/<file>` (`.js`,
`.css`) and, for the terminal, `/term` and `/xterm/<file>`. How to add one:
`core/skills/app-ui/SKILL.md`.
