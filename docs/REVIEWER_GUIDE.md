# Reviewer guide

This repository is the **agent implementation**, separate from the
[HHC 2026 report](https://hhc2026.predefender.com/). The report contains the
security findings, objective investigations and
[five recorded Story Mode videos](https://hhc2026.predefender.com/methodology/recorded-playthrough/).

## What the recordings establish

Codex used this local CLI, challenge specialists, the analyst's writeups and
live game feedback while the analyst supervised. The recorded player reached
all 24 Story objective markers and the castle ending. The run required
intervention when routes, challenge sessions or local tools failed. The videos
show a **reference-assisted campaign**. They do not establish that every
solution was independently discovered or that one unattended prompt can
complete the game on a new player. Earlier player identities were development
or rehearsal work, not fresh completions for the recorded player.

## Try a bounded live exercise

Follow [Codex and Chrome setup](CODEX_SETUP.md) for installation, a separate
Chrome CDP profile, the player baseline check and a one-objective Codex prompt.
The agent borrows one authenticated HHC tab. It supplies no player account,
credentials or browser profile. Keep other browser agents stopped during the
exercise. The separate writeup repository is needed to repeat the same
reference-assisted workflow; without it, review the offline code and the
implemented live paths.

Do not treat a pre-existing badge, HTTP 200, NPC greeting or local score as a
fresh solve. A technical response, NPC closing dialogue, Story objective
marker and endgame record are distinct checks. The player baseline separates
prior progress from actions during the current session. If a challenge
instance is unavailable, record that block rather than inventing completion.

## Reproduce the offline checks

From the repository root on Windows, with Node.js and npm installed:

```powershell
npm.cmd ci
npm.cmd test
node agent/story-readiness.cjs
```

The **532 offline tests** cover navigation, browser scoping, challenge
specialists, state transitions and failure handling with mocks and fixtures.
They do not connect to the live game. `story-readiness.cjs` inventories source
paths and deliberately labels the full campaign incomplete until its live
player evidence is checked.

## Read the implementation

| Question | Source |
| --- | --- |
| How is Chrome borrowed without owning the user's browser? | [Browser attachment](../agent/browser-session.cjs) and [challenge tab scope](../agent/tab-scope.cjs) |
| How does the agent move through the game? | [Navigation](../agent/navigation.cjs), [map travel](../agent/map-travel.cjs) and [world model](../agent/world.cjs) |
| How are objectives selected and routed? | [Story target selection](../agent/story-next-target.cjs) and [automatic steps](../agent/story-auto-step.cjs) |
| How are challenge results distinguished from Story completion? | [Challenge adapters](../agent/challenge-adapters.cjs), [lifecycle](../agent/objective-lifecycle.cjs) and [Story session](../agent/story-session.cjs) |
| How does a bounded worker report a block? | [Story worker](../agent/story-runner.cjs) and [CLI guide](../agent/README.md) |
| How are the trust and evidence boundaries defined? | [Architecture](../ARCHITECTURE.md) and [published methodology](https://hhc2026.predefender.com/methodology/) |

`runs/`, `world/` and `artifacts/` may contain private session evidence. They
are excluded from this Git repository. Review the public report for bounded
observations and explicit limitations; do not ask a reviewer to publish local
browser state or raw progression proofs.
