#!/bin/bash
# Session-start check that this bench's core scheduled jobs run: every
# core/tools/<name>/schedule.plist installed, loaded and matching its template.
# Writes .git/bench-notices/schedules naming each job that does not and the
# command that fixes it; deletes that notice once every job runs. A one-per-Mac
# job that runs for another bench counts as running. Updates install the jobs
# (core/bench-update/update.sh), so a notice means an install failed.
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
[ "$(uname)" = Darwin ] || exit 0
d="$(git rev-parse --git-dir 2>/dev/null)/bench-notices"
[ -n "$d" ] || exit 0
jobs=$(bash core/bin/install-schedules.sh --missing --core 2>/dev/null | tr '\n' ' ' | sed 's/ $//')
if [ -z "$jobs" ]; then rm -f "$d/schedules"; exit 0; fi
mkdir -p "$d"
printf 'Scheduled jobs not running in %s: %s. Fix: bash core/bin/install-schedules.sh %s\n' \
  "$(basename "$(pwd -P)")" "${jobs// /, }" "$jobs" > "$d/schedules"
