# Bench update

Keeps a bench current with the bench template named by `BENCH_UPSTREAM_URL` in
`config/bench.env`. A bench without that line takes no updates.

- **Check (automatic).** When a Claude session starts, `check.sh` looks at the
  template once a day. If it has new changes it shows "Bench update: N new
  change(s) … Type /update". Nothing shows when you are up to date. If the
  template can't be reached it stays quiet for three days, then warns once a
  day until it gets through.
- **The template is the source of truth for `core/`.** Every bench sends its
  own `core/` changes there and takes everyone else's; no bench is special.
- **Nightly (automatic).** After the nightly auto-push, `auto.sh` first sends
  this bench's `core/` changes to the template (`publish.py`): a file the
  template has not changed since this bench last took it is committed straight
  to the template. Then it applies the template's changes and pushes them. A conflict (a file changed here and in
  the template) is undone and becomes a pull request on the template holding
  this bench's version, branched from the template version this bench last
  matched, so GitHub's *Resolve conflicts* merges it. Once merged, the next
  night applies it everywhere. You hear about it by Slack self-DM (else a macOS
  notification) and a notice at the next session start. Opening the pull
  request needs `gh` logged in with write access to the template, and a file
  holding personal details (`core/bin/scan-personal.sh`) is never sent: those
  wait for `/update`.
- **Apply (`/update`).** `update.sh` applies the template's new changes as one
  commit, then relinks skills (`core/bin/link-skills.sh`). Your `convos/`,
  `personal/`, `config/keys.env`, `config/bench.env` and
  `.claude/settings.local.json` are never touched. When a file you changed was
  also changed upstream, Claude merges the two; if that needs your judgement it
  undoes the update and tells you which files and why.
- **Layout (every run).** `shape.sh` removes old skill copies left in
  `skills/` (their home is `core/skills/` or `personal/skills/`), moves a skill
  found only there into `personal/skills/`, and creates `master-instructions.md`
  from `master-instructions.template.md` when the bench has none.
- **Scheduled jobs (every run).** Every `core/tools/<name>/schedule.plist`
  job that is not installed, not loaded or outdated is installed
  (`core/bin/install-schedules.sh`), on a new bench and after every update. The
  nightly run leaves out auto-push, the job it runs inside; `/update` installs
  it. A job that still does not run shows as a notice at session start
  (`core/bin/check-schedules.sh`) with the command that fixes it, and in the
  nightly Slack message; the notice clears once the job runs.
- **Core only.** `BENCH_UPDATE_SCOPE=core` in `config/bench.env` limits updates
  to `core/`, for a bench that was not made from the template.
- `config/bench-upstream` records the template version last applied.
