---
description: Show the current HHC Story worker phase
---

Report this local Story worker status in concise British English:

!`node agent/story-runner.cjs status`

Recent live objective activity (counts only; no raw challenge data):

!`node agent/story-progress.cjs`

If the worker is running, explain which phase it is on. If it is blocked or
needs a specialist, state the recorded reason. Do not claim an objective was
completed unless the status explicitly verifies it.
"No event in the last 45 seconds" describes the event log window, not worker
health or minutes elapsed. While running, `currentObjective` is the active
task; `lastOutcome` must not be described as a second active objective.
The short event window does not erase earlier verified completions. When blocked,
name the unavailable objectives from `lastOutcome.objectiveIds` and distinguish
them from any previously completed objective.
