# Established-player Story Mode replay, 22 December 2026

This was a reference-assisted technical replay on the established Story Mode
player. The game already displayed 25 objective completion markers before the
attempt. No fresh objective completion is claimed.

## Browser and route

- The borrowed Chrome CDP endpoint on port 9222 answered. `story preflight`
  found one Story Mode player and 25 prior completion markers.
- `campaign story init --rehearsal` recorded the baseline and the existing
  `world/challenge-status` and `world/objectives` runtime directories. It did
  not delete or reinterpret those records.
- The map travelled from Orientation to Castle Approach. Grid navigation then
  reached the Holiday Hack Hero terminal; every step printed a verified cell.

## Technical result and return

- The Story technical adapter played the Expert song `winter_oveland_hard`.
  It fired 402 notes, recorded 402 good hits and no misses, and received HTTP
  200 with `success: true` and `challengeCompleted: true`.
- The agent returned to Noel Boetie. Dialogue was observed, but the objective
  marker predated the attempt; the follow-up result was
  `prior-completion-rehearsal`, with `freshObjectiveCompletion: false`.
- A scoped tab operation focused and then closed the one new Hero challenge
  tab, leaving the original game tab open.

## Integration change

The previous rehearsal initialiser refused any existing local runtime. That
was appropriate for a fresh-player claim but prevented `/play-story` from
running in this established workspace. It now allows existing runtime only
for a rehearsal and records the prior markers. The `/play-story` instructions
start with a live preflight and visible Hero replay before source auditing.
The writeup reader also strips an optional UTF-8 BOM from Markdown supplied
to the agent while hashing the original bytes for provenance.

After an OpenCode desktop run displayed only the expanded `/play-story` prompt
and `Working` with `qwen3.5:4b`, the command was shortened. Its first step is
now an OpenCode shell expansion of `node agent/story-kickoff.cjs`, which runs
before model planning. A direct test returned `story-kickoff-ready` after
travelling from Orientation to Castle Approach and walking to Noel. This
tests the kickoff command against Chrome; OpenCode desktop execution of the
updated slash command still requires a separate observation.

The user then observed that the revised command moved the avatar to Noel in
Castle Approach. No new Hero tab scope appeared while OpenCode continued
working. The command therefore now also expands a second deterministic shell
step, `story-hero-replay.cjs`, before model planning. It waits for Noel's
approach, scopes the Hero tab, runs the technical replay, contacts Noel and
closes the tab in a `finally` block. Its orchestration checks passed offline;
the updated two-step slash command has not yet been observed in OpenCode.

## Orientation replay before Castle Approach

The original kickoff travelled straight from Orientation to Castle Approach.
That skipped the first objective in a whole-game rehearsal. The existing
Orientation solver also accepted Jingle's prior closing dialogue as a resumed
completion before opening HumanCHECK. Rehearsal mode now bypasses that
short-circuit and tries the terminal. It never writes a fresh completion from
an established player's old badge marker.

A live replay travelled from Castle Approach back to Orientation. The agent
walked to the terminal, opened the HumanCHECK iframe, activated its checkbox
control and pressed Verify without choosing a tile. The challenge frame
displayed success. Jingle was contacted afterwards; his current dialogue
did not repeat the original closing sentence. The recorded result is
`technical-complete`, `uiVerified: true`, `npcContacted: true`,
`npcClosingConfirmed: false`, `priorCompleted: true`, and
`freshObjectiveCompletion: false`. The `/play-story` kickoff now performs this
replay before the Castle Approach and Hero steps.

## KubeChall launcher correction

The later OpenCode run reached `termK8s` in Constellation Command and opened
the correct GateXOR page. Its **Time Travel (launch)** button starts a separate
KubeChall instance; the terminal page is not the satellite pinger itself. The
first technical attempt waited three minutes for a link and failed. Read-only
inspection of the page and its public widget showed why: `gxorSend` discards
`RESPAWN` while its WebSocket is reconnecting. The page reported that it was
reconnecting, then connected, with no running instance. A later launch did
open a separate KubeChall tab. No Kubernetes technical result is claimed from
that observation.

The Story adapter now waits for the GateXOR connection and initial status
before launching, reuses an existing GateXOR or KubeChall tab, waits for the
instance link, and brings the nested challenge tab to the front. Focused
tests cover reuse, connection-before-click order and nested-tab focus. The
live OpenCode run was still handling another objective when this fix was
made, so the corrected adapter needs a subsequent live replay.

`node --test agent/*.test.cjs` passed 278 tests after these changes. The broader
`npm test` remains red in unrelated, locally modified Portal tests. This
replay proves a connected Chrome route and one technical challenge run; it
does not establish a fully automatic 24-objective campaign or an OpenCode UI
session.
