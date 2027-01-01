# Agent CLI

Run these commands from the repository root. The
[Codex and Chrome setup guide](../docs/CODEX_SETUP.md) explains how to start a
separate Chrome profile, connect to the game and select a Story Mode player.
The CLI uses the already authenticated tab at `http://127.0.0.1:9222` by
default. Set `HHC_CDP_ENDPOINT` for a different local port.

## Observe before acting

```powershell
node agent/run.cjs story preflight
node agent/run.cjs inspect
node agent/run.cjs campaign story status
node agent/run.cjs map list
```

Preflight reads the mode and visible completion count; `inspect` reads the
current scene without moving. `campaign story status` checks the baseline,
session and source coverage. The readiness audit is a code inventory, not a
live proof of progress.

## Move and interact

```powershell
node agent/run.cjs map travel 'Castle Approach'
node agent/run.cjs plan <npc-id>
node agent/run.cjs navigate <npc-id>
node agent/run.cjs talk <npc-id>
node agent/run.cjs open-terminal <terminal-id>
```

Map travel requires an exact unlocked marker. Navigation checks the observed
position after movement and records local screenshots. `talk` collects NPC
dialogue; a repeated message is a stopping heuristic, not proof that the NPC
has nothing else to say. Terminal opening requires an observed challenge tab
or frame before it reports success.

Before a challenge that opens tabs, start a scope and clean it up afterwards:

```powershell
node agent/run.cjs tabs begin <objective-id>
node agent/run.cjs tabs focus
node agent/run.cjs tabs cleanup
```

`tabs focus` selects a newly opened trusted challenge tab. `tabs cleanup`
closes only trusted challenge tabs created after `tabs begin`; it preserves
the game tab and unrelated tabs.

## Story objective checks

An established player must use a rehearsal session:

```powershell
node agent/run.cjs campaign story init --rehearsal
node agent/run.cjs campaign story technical objHero
node agent/run.cjs campaign story npc-test objHero
```

For a player with zero completion markers, `node agent/story-kickoff.cjs`
selects an isolated `runs/players/<fingerprint>/` runtime. The fingerprint is
derived from the displayed player name and is a continuity check, not account
authentication. A matching Story session must be maintained for subsequent
objective actions. The [reviewer guide](../docs/REVIEWER_GUIDE.md) explains
why a technical result, NPC closing dialogue, badge marker and ending must be
checked separately.

The local Story worker can also be started directly:

```powershell
node agent/story-runner.cjs start --wait 25
node agent/story-runner.cjs status
```

It stops or defers at a concrete gate; it is not evidence of an unattended
complete campaign. Keep the game visible and inspect its status before making
another browser action. Challenge instances may expire, and some specialists
need Python 3 or Kali WSL tools.

## Local evidence

The agent writes checkpoints and run records under `world/`, `runs/` and
`artifacts/`. These paths are ignored by Git. Keep authenticated browser
state, raw challenge material and progression proofs out of public commits
and model prompts. The published report contains bounded evidence and the
recorded playthrough.
