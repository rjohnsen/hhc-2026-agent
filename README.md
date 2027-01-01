# HHC 2026 Story Mode agent

This repository contains the Node.js browser agent used in the
[recorded Holiday Hack Challenge 2026 playthrough](https://hhc2026.predefender.com/methodology/recorded-playthrough/).
Codex directed the local tools and challenge specialists while the analyst
supervised the game, supplied manual writeups, investigated blocks and checked
results. This was a **reference-assisted** run, not an unattended demonstration
that an agent independently discovered every solution.

## Why it exists

The agent makes a long game investigation inspectable and repeatable. It
observes the current player and scene, plans routes, moves through the game,
opens challenge surfaces, calls specialist solvers and checks the response.
It tracks a challenge result, NPC follow-up, Story objective marker and ending
as separate observations. A prior marker or an answer from a writeup is never
presented as a fresh, independently derived solve.

The [security assessment](https://hhc2026.predefender.com/report/) contains the
findings; the [AI methodology](https://hhc2026.predefender.com/methodology/)
explains what the analyst, Codex and local code each contributed.

## Start here

1. [Codex and Chrome setup](docs/CODEX_SETUP.md) — clone, install, attach a
   separate Chrome profile and try one bounded Story objective.
2. [Reviewer guide](docs/REVIEWER_GUIDE.md) — claims, evidence limits and a
   short route through the implementation.
3. [Architecture](ARCHITECTURE.md) — browser ownership, observation, navigation,
   lifecycle and specialist boundaries.
4. [Agent CLI](agent/README.md) — common commands and their effects.

To run the offline suite from the repository root on Windows:

```powershell
npm.cmd ci
npm.cmd test
node agent/story-readiness.cjs
```

The suite currently has **532 tests**. It uses mocks and fixtures; passing it
does not prove a live objective or a complete new-player campaign. The source
readiness audit describes implemented paths, not the current player's progress.

## What is in the repository

| Path | Purpose |
| --- | --- |
| `agent/browser-session.cjs`, `agent/tab-scope.cjs` | Borrow one authenticated game tab and manage challenge tabs without taking ownership of Chrome. |
| `agent/run.cjs`, `agent/navigation.cjs`, `agent/map-travel.cjs` | Inspect, navigate, travel and interact through observed game state. |
| `agent/challenge-adapters.cjs`, `agent/*-solver.cjs` | Select and execute challenge-specific paths. |
| `agent/objective-lifecycle.cjs`, `agent/story-session.cjs` | Keep technical, NPC and Story completion checks distinct; record the initial player baseline. |
| `agent/story-kickoff.cjs`, `agent/story-runner.cjs` | Start or resume bounded local Story work and report a concrete block. They can run directly with Node.js; Codex used local tools during the recordings. |
| `portal-*.cjs`, `audit_portal_protocol.py` | Holiday Portal protocol analysis and experiments. |
| `agent/vendor/iis2shell/` | Attributed third-party proof of concept and its licence, used by a scoped specialist. |

The manual objective writeups live in the separate report repository and are
not included here. Set `HHC_WRITEUPS_ROOT` to an authorised local copy of its
`content/articles` directory if the repositories are not siblings. A solver
that follows a writeup remains reference-assisted, even when it executes and
verifies the game steps itself.

## Boundaries

The agent connects to an **already authenticated** Chrome Story Mode tab over
local CDP. It does not supply an account. Keep only one game tab on that
connection and do not run another browser agent against it at the same time.
`runs/`, `world/`, `artifacts/` and browser profiles are local, ignored by Git
and excluded from this publication because they may contain session evidence.

The five videos reached all 24 Story objective markers and the castle ending
with human–Codex interventions. They do not establish a fully unattended
one-prompt completion on a fresh player. Some specialist paths depend on live
challenge instances or local Python and Kali WSL tools. Review each observed
technical response, NPC exchange, badge marker and ending separately.
