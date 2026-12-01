# core

The part of the bench every bench shares: skills and bench machinery. It is
published to the bench template, and benches take it with `/update`.

- `skills/` — skills any bench can use. Linked into `.claude/skills` by
  `bin/link-skills.sh`, next to the bench's own skills in `personal/skills/`.
- `rules.md` — rules every session follows, loaded by `@core/rules.md` in the
  bench's `CLAUDE.md`.
- `env/` — Cursor, Warp and Claude Code settings the bench needs, merged into
  the machine's files by `env/apply.py` on setup and on every `/update`.
- `bench-update/` — the daily update check and `/update`.
- `bin/` — `link-skills.sh`, `scan-personal.sh` (blocks publishing when core
  holds a personal detail), `notices.sh` (shows notices from unattended jobs at
  session start, after `check-schedules.sh` notes any core scheduled job that
  is not running).

Rules for anything in `core/`:

- No personal details: no names, e-mail addresses, home paths, Slack or Jira
  IDs, hosts or domains. A bench's own values live in `config/`.
- A skill that needs bench-specific steps says so through an overlay: it reads
  `personal/overlays/<skill>.md` first, and the overlay wins.
- Any bench may edit core: the nightly run sends the change to the template,
  and every other bench takes it the night after.
