# Reviewer guide

This repository is the **agent implementation**. The companion Hugo report in
`hhc-2026-private` contains the objective writeups and five recordings of the
recorded Story Mode playthrough. The recordings show a reference-assisted
run: Codex used the analyst's writeups, existing solvers and live game feedback.
The analyst intervened when a route, challenge session or local tool failed.
The run reached all 24 Story objective markers and the castle ending. It is not
evidence of independent discovery for every objective or of a fully unattended
one-prompt campaign. Earlier runs on other player names are development or
rehearsal evidence, not completions attributed to the recorded player.
Codex drove the recorded browser campaign using the local CLI and specialist
code; the OpenCode command below is an optional, separate entry point.

## Try the agent locally

The [Codex setup guide](CODEX_SETUP.md) gives a Windows PowerShell walkthrough:
clone and test the repository, launch Chrome with a separate CDP profile,
verify the Story Mode player, and run a bounded Codex-led demonstration. It
also explains how to provide the separate writeup repository. Start there if
you want to exercise the code rather than only read it.

## Reproduce the offline checks

From the repository root, with Node.js and npm installed:

```powershell
npm.cmd ci
npm.cmd test
node agent/story-readiness.cjs
```

The tests use mocks and fixtures. `story-readiness.cjs` inventories source
paths and deliberately labels them partial until live player evidence is
reviewed. Neither command connects to the game or proves a fresh completion.

## Read the implementation

1. [Browser attachment](../agent/browser-session.cjs),
   [tab scoping](../agent/tab-scope.cjs), and [navigation](../agent/navigation.cjs)
   constrain actions to the borrowed game session.
2. [Story target selection](../agent/story-next-target.cjs) orders the
   objectives; [automatic steps](../agent/story-auto-step.cjs) travel to the
   current surface and check the ending.
3. [Challenge adapters](../agent/challenge-adapters.cjs) bind objective IDs to
   specialists. [Lifecycle state](../agent/objective-lifecycle.cjs) keeps a
   technical response distinct from NPC dialogue and the Story marker.
4. [OpenCode command](../.opencode/commands/play-story.md) can start the local
   [Story worker](../agent/story-runner.cjs). It reports a real block rather
   than treating model thinking as game progress; it was not used to drive the
   five recordings.
5. [Architecture](../ARCHITECTURE.md) explains the trust boundary and the
   individual solver approaches.

## Optional OpenCode Story Mode experiment

Live play requires an authenticated HHC Chrome tab with loopback CDP access
(default `http://127.0.0.1:9222`, override with `HHC_CDP_ENDPOINT`). Keep only
one HHC game tab in that borrowed browser connection and stop other agents
before starting. The agent does not supply an account or a browser profile.
The writeups can be placed in a sibling `hhc-2026-private/content/articles/`
directory or selected with `HHC_WRITEUPS_ROOT`.

```powershell
node agent/run.cjs story preflight
node agent/run.cjs campaign story init --rehearsal  # established player only
```

For a player with no completion markers, let `/play-story` establish its fresh
session; do not initialise rehearsal. OpenCode loads `AGENTS.md` and uses
`.opencode/commands/play-story.md`. The local Ollama configuration in
`opencode.json` is an example, not a requirement for the deterministic worker.
The worker can be started directly with
`node agent/story-runner.cjs start --wait 25` and inspected with
`node agent/story-runner.cjs status`. Some specialists require Python 3 and
Kali WSL tools; external GateXOR instances must also be available.

The run may pause on a live gate. Read the reported reason, repair that bounded
step, and resume. Do not interpret an existing badge, HTTP 200, or NPC greeting
alone as a fresh objective completion. The local `runs/`, `world/` and
`artifacts/` directories contain private session evidence and are excluded
from the review repository.
