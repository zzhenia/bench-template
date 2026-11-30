---
name: branch
description: Branch a side issue out of this conversation into a new Cursor terminal tab, briefed with what this session already knows about it. Usage: /branch <the issue>
---

If `personal/overlays/branch.md` exists in this bench, read it first; where it differs from the steps below, it wins.

The user raised a second issue mid-conversation and wants it worked in its own tab. The text after `/branch` is the issue. If it is empty, ask for it in one line and stop.

1. **Pick the convo.** Use this session's `>>` topic unless the issue clearly belongs to another existing `convos/<name>/` (check `ls convos/`). Never create a convo folder here.
2. **Write the brief** to `<scratchpad>/branch/<slug>.md`, from this conversation only (no new research):

   ```
   title: <Convo name> <issue, 2–4 words, title case>
   >><convo> Branched from another session. <The issue, in the user's words.>

   Known so far: <facts, file paths, numbers, decisions from this conversation that bear on the issue>
   Answered already: <what the user decided; do not ask again>
   Not this tab's job: <what stays in the original session, one line>

   Start by saying in one short message what you understand the task to be, then work it.
   ```

   - Only what bears on the issue; leave out the rest of this conversation.
   - Ticket keys always carry their title.
   - Clear the folder first so only this brief is in it.
3. **Open the tab:** `python3 core/tools/catchup/catchup.py branch <scratchpad>/branch`. It opens a new Cursor terminal tab with an AI session that gets the brief as its first message (`CATCHUP_AI=codex` for Codex). Needs Cursor frontmost and Accessibility permission for Cursor, as for `catchup`.
4. **Reply with one line:** `Branched: <title>`, or the `FAILED` line. Then carry on with this conversation where it was; do not work the branched issue here.
