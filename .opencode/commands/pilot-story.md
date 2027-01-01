---
description: Rehearse one HHC 2026 Story objective with bounded token use
---

Demonstrate one writeup-guided Story Mode objective on the already established
player. Stop after `objSarif`; do not continue to another objective. Keep the
response brief and avoid copying large game state, source files or test logs
into the conversation.

1. Read `AGENTS.md` and the SARIF writeup at
   `hhc-2026-private/content/articles/sarif/index.md` from the sibling report
   repository (or `HHC_WRITEUPS_ROOT`). Record the writeup's SHA-256
   locally. Preserve unrelated working-tree changes.
2. Run `node agent/run.cjs campaign story status`. Require a matched
   `rehearsal` session for the current Story Mode player. Stop if the player
   changed or CDP is unavailable; do not initialise a fresh-player session.
3. Use `node agent/run.cjs map travel Castle Approach`, then
   `node agent/run.cjs campaign story technical objSarif`. The technical result
   must show the live ClausCode review accepted all three remediations.
4. Run `node agent/run.cjs campaign story npc-test objSarif` to contact
   Wunorse Openslae. Record whether `objSarif_completed` was present before
   the attempt and report it as prior state.
5. Stop and give a compact result: route, technical verification, NPC contact,
   prior completion, run evidence references, writeup hash and any blocker.

Limit this pilot to 20 shell/tool actions. If a command fails, investigate only
the immediate cause within that limit, then stop with the observed blocker.
Do not claim a fresh objective completion on this established player.
