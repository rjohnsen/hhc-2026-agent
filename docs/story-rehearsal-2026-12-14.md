# Story Mode rehearsal on an established player

**Date:** 14 December 2026

**Updated:** 18 December 2026

**Mode:** Story Mode, established player

**Purpose:** exercise live navigation, technical challenge execution and evidence handling before attempting a clean-account campaign.

The session preflight found **23 existing completion markers**. These are badge tokens, not a count of independently solved objectives. The rehearsal cannot certify a fresh Story Mode completion. The agent's `campaign story objective` command correctly refused to do so on this session.

## Observed results

| Test | Observation | Limit |
| --- | --- | --- |
| Map travel | Verified Orientation → Castle Approach, Castle Approach → Pyramid, Castle Approach → Orientation, and Corridor → Orientation. An undiscovered `???` pin was rejected as locked. | Only visited destinations were tested. |
| Holiday Hack Hero | The agent replayed *Winter Oveland – But Harder* on Expert: 153 Great, 249 Good, 0 Miss, 402 automated note actions, 100% accuracy. The challenge server returned HTTP 200 with `success: true` and `challengeCompleted: true`. | The UI explicitly said **“Challenge already completed”** because this player had won earlier. This is a technical replay, not a new objective completion. |
| NPC return | The agent reached Noel, completed a dialogue interaction and observed the existing `objHero_completed` marker. | The run recorded `priorCompleted: true` and `freshObjectiveCompletion: false`. |
| Castle Approach exploration | Eleven NPCs were attempted. Six dialogues reached a repetition stop, four sponsor booths yielded partial coverage, and Snowman returned no completed response. | The exploration report says `incomplete`; this is not full world coverage. |
| CLI Whetstone | The Pyramid exit labelled `pyramid-passageway` transitioned to Corridor. Live inspection showed that Corridor contains `termWhetstone` and Bubble Lightington. The agent opened the terminal, learned twelve answers from a lost first round, restarted through **TRY AGAIN**, then won the second round with 12/12 correct and 60 points against the leading bot's 29. It returned to Bubble Lightington. | The objective marker already existed on this player. The challenge was solved again, but fresh Story Mode objective completion remains unverified. |
| Sorting game | The agent opened `termSorting` in Castle Approach and played a new SaaS game from an empty reference action mapping. The server reported a win after 12 turns, all 12 classified correctly. It then reached Ribb Bonbowford. | The objective marker was already present. A later replay was unavailable; the agent now rejects that old `won` response as technical proof. |
| SARIF | The agent opened `termSarif` in Castle Approach, fetched the live ClausCode source, applied three targeted remediations and received HTTP 200 with `CCC-001`, `CCC-002` and `CCC-003` passed. It then reached Wunorse Openslae. | The objective marker was already present, so the NPC return does not prove fresh completion. |
| DTMF | The agent fetched the published train station WAV, measured eight dual-tone frequency pairs and derived the eight-digit PIN. It then reached Shifty McShuffles in Castle Approach. | The Story badge was already complete, so no fresh PIN submission occurred. |
| 5n4ck3y | The agent read the ticket code from the live item, decoded 16 Morse characters from the panel's generated timing, observed guest vault denial, tested prototype pollution, opened the vault and entered the recovered vend code. The panel entered `vending`; Fitzy Shortstack was contacted afterwards. | The objective marker already existed, so this proves a new technical replay and NPC contact, not fresh objective completion. |
| Kubernetes Introduction | The agent opened `termK8s`, launched the challenge instance, proved command execution as UID 1000, observed the mounted Service Account, obtained a complete Kubernetes permissions review, used its named impersonation permission, and recovered the flag field from a Secret. It then reached Morcel Nougat. | The badge was already complete. No fresh flag submission or objective completion was observed. |
| Reversing Introduction | The agent read the live binary strings and decompiled functions, derived nine answers from the call graph and buffer sizes, and received nine accepted step submissions. It then reached Poinsettia McMittens. | The Story objective marker already existed, so this is a technical replay and NPC contact, not a fresh objective completion. |

The map test exposed an overlap between the badge's **[Exit]** navigation and the Orientation pin in one view. The travel command now checks the selected pin again and activates that exact map control. Corridor → Orientation was then verified live.

## Hero evidence

The local screenshot and event record captured the note count, hit breakdown
and server response. The separate NPC record states `priorCompleted: true` and
`freshObjectiveCompletion: false`. Those raw records stay outside Git.

## Whetstone evidence

On 14 December, two separate command invocations established the technical path: the first round produced 0/12 correct and twelve revealed answers; the second submitted twelve answers and the server reported a win. Local runs `2026-12-14T14-25-37-510Z-f7b2597a` and `2026-12-14T14-32-51-062Z-983fadd8` preserve those observations.

On 15 December, the agent repeated the process from an empty local answer database with **one** `campaign story technical objWhetstone` invocation. The first round learnt twelve answers and lost; the automatic retry submitted all twelve answers from live reveals and won 12/12, scoring 60 against the leading bot's 30. The evidence manifest for each round says `live game observations only`; all twelve second-round submissions are labelled `learned-from-live-reveal`. The screenshot SHA-256 is `cdfee82235e053c89fc975e83dd2568b51af928a89b00d58a897a6b2ba12f31c`. Local runs `2026-12-15T07-00-52-079Z-55c1bdb0` and `2026-12-15T07-06-37-283Z-a9c3df37` contain the losing and winning rounds, respectively.

The earlier evidence manifest used a generic source label that could imply writeup use, even though the independent policy excluded that file. The 15 December run verifies the corrected provenance labels. Both successful runs contacted Bubble Lightington, but the old player already had `objWhetstone_completed`; the single-command run explicitly records `priorCompleted: true` and `freshObjectiveCompletion: false`.

## Sorting evidence and correction

Local run `2026-12-15T07-18-22-616Z-20d77183` recorded `sorting_game_won` with `knowledgePolicy: independent`, 12 turns and 12 correct answers. The technical result was based on a fresh game summary, not the old badge. The UI remained on its start screen after the API interactions, so its screenshot is not presented as result evidence. Local run `2026-12-15T07-19-15-199Z-1cb5d6d4` records contact with Ribb and `priorCompleted: true`, `freshObjectiveCompletion: false`.

A repeat exposed an error in the original verifier: the server still returned its old winning summary after **zero** new actions. Local run `2026-12-15T07-20-37-019Z-ce989867` therefore contains an invalid `technical-verified` event. The verifier now requires recorded actions, and run `2026-12-15T07-22-11-103Z-aa1738ad` correctly reports `technical-unverified` with `replay-unavailable`. This old account cannot provide a second independent Sorting playthrough; a clean player is needed to validate the full Story objective and capture per-turn decision evidence.

## SARIF evidence

Local run `2026-12-15T07-28-46-833Z-eadea327` records the challenge source hash, the remediated source hash and the review API's acceptance of all three findings. The hashes are `f781ea3da7479a025db93c8f3d67bbad50ff7d7b66b2644e176f7fa0e9844acf` and `e41fcc5a33c44bf7415447d1cd211967429551be3bd8aea1615a30add96b5dbd`, respectively. Local run `2026-12-15T07-29-17-158Z-01c9d7cd` records contact with Wunorse and `priorCompleted: true`, `freshObjectiveCompletion: false`. A subsequent review with the same source and changes also passed after the agent closed an unrelated open NPC dialogue.

## DTMF evidence

Local run `2026-12-15T07-42-09-401Z-b8e7f233` records the WAV SHA-256, a 48 kHz sample rate, a 98.424-second duration and eight measured frequency pairs. The WAV SHA-256 is `45fb642dec5cf9cb126bf7972fba7cb5a8bdde74d96088c361b340d5a05c8635`. The trace omits the derived PIN. The Story badge returned `already-complete`, so this run verifies the audio analysis but **does not** verify a new badge submission. Local run `2026-12-15T07-42-20-010Z-59babb82` records contact with Shifty and explicitly sets `priorCompleted: true`, `freshObjectiveCompletion: false`.

## 5n4ck3y evidence and failed hypothesis

The first maintenance test saved a `constructor.prototype` payload, but the vault remained inaccessible. The agent did not count that as a bypass. A subsequent live test of a `__proto__` payload changed the result: the console first denied the guest, then accepted the preference change and opened the vault. The machine entered `vending` after the derived code was entered.

The single-command Story replay in local run `2026-12-18T07-40-18-857Z-5dc7b507` obtained the ticket code from the in-game item, decoded sixteen Morse symbols from the panel's live timeline, recorded the denied guest baseline and the opened vault, and observed `panelState: vending`. The recorded proof keeps code lengths but omits the service flag and vend code. Local run `2026-12-18T07-40-39-673Z-7a6e6284` records Fitzy contact with `priorCompleted: true` and `freshObjectiveCompletion: false`. The old badge is not used as technical proof.

## Kubernetes evidence

Local run `2026-12-18T08-05-13-856Z-e07791b6` records the shell marker, UID 1000, mounted token, complete `SelfSubjectRulesReview`, a permission to impersonate `secrets-viewer`, and a successful list of one Secret containing a flag field. The agent derived the flag from the live response; its trace contains only a SHA-256 digest. The Story badge reported `already-complete`. Local run `2026-12-18T08-05-27-729Z-fb2d1e9b` records Morcel contact and `priorCompleted: true`, `freshObjectiveCompletion: false`. The challenge instance expires, so these observations cannot substitute for a fresh-account submission.

## Reversing Introduction evidence

Local run `2026-12-18T08-16-56-463Z-a62fee8f` records hashes for the string list and five decompiled functions, the derived call graph and buffer sizes, and nine accepted submissions. A second run, `2026-12-18T08-17-41-914Z-950faf7d`, records Poinsettia contact with `priorCompleted: true` and `freshObjectiveCompletion: false`. The original hardcoded answer table has been removed; the accepted answers were calculated from the live binary views. A later run, `2026-12-18T08-19-15-609Z-b1974df4`, correctly rejected the already completed learning-platform session as `replay-unavailable` because it made no new submissions. A clean player is still required to verify new Story objective completion.

## Campaign readiness

This was a **bounded technical rehearsal**, not the promised one-prompt campaign. The current readiness check reports 22 objective entries: nine have partial Story paths, eight have CTF or specialist paths only, and five have no adapter. No clean-account end-to-end Story campaign or OpenCode prompt execution has yet been demonstrated. These remain the acceptance tests for a claim of full autonomy.

On 18 December, a further probe reached the Holiday Hack Z terminal in Pyramid, but clicking it produced no new challenge tab or frame on this established player. Santa's Game of Ice did open a new tab. Its training API returned a 16 × 13 live board, seven Frost Pulses, five available edits and the habitat objective. A first B3/S23 beam search found no qualifying plan. The known control sequence from the writeup also did not appear stable under that local fixed-point test, so the search model is incomplete; no Ice completion was claimed. The terminal command now distinguishes an observed challenge surface from an unverified click.
