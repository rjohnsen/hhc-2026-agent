---
description: Play HHC 2026 Story Mode with a fresh or established player
---

Start the local Story worker now. It checks that the borrowed game window is
visible, then moves the player and runs the registered Story adapters. The
command waits briefly for an observed phase; the worker continues after this
OpenCode response.

!`node agent/story-runner.cjs start --wait 25`

Give one concise British English status update from the command result, then
finish this response. If the worker is running, tell the user to use
`/story-status` to see its latest phase. Do not poll, read writeups, plan a
second campaign, or control the browser in this response. If the worker is
blocked or needs a specialist, state its exact reason and stop. A later turn
can investigate that one blocker from the writeup after the worker has stopped.
Treat existing badge markers as prior progress, and never claim a complete
autonomous campaign without its own evidence.
