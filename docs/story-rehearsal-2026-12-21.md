# Story Mode rehearsal, 21 December 2026

This was a reference-assisted replay on an established player.
Both bonus objective markers were already present in that player's earlier
history, so the observations below establish that the current challenges
accepted the actions, not that the agent independently discovered or freshly
completed the objectives.

## Observed play

1. The agent navigated Castle Approach to Jared Folkins's `termNemetwiist`.
   GateXOR opened a storefront tab. The tab scope selected the nested store
   using CDP `openerId`, even when the browser listed its parent last.
2. A direct 100,000-point `/api/redeem` request was rejected by anti-cheat.
   The storefront's separate `/redeem` route accepted the coupon documented
   in the manual writeup, returned `valid: true`, `discountPercent: 50` and
   `completed: true`, and the game showed `objNemetwiist_completed`.
3. Tab cleanup closed the two challenge tabs and left the original game tab.
4. The agent navigated to Chris Davis's `termNemetwiistSoc`. The six evidence
   files were examined. The five answers in the report were accepted as
   `Confirmed`; the case reported completion, and the game showed
   `objNemetwiistSoc_completed`.
5. The Security Desk tab was closed. One game tab remained.

The full evidence and British English case narratives are maintained in the
separate report repository under `content/articles/nemetwiist/` and
`content/articles/nemetwiist-security-desk/`.

## Tab handling

`node agent/run.cjs tabs begin <objective-id>` records existing CDP target IDs.
`tabs focus` brings the deepest new trusted challenge tab to the front.
`tabs cleanup` closes only trusted challenge tabs created after `begin`.
It never closes the game tab or a pre-existing or unrelated tab. The
`/play-story` prompt now directs OpenCode to use these commands for each
objective. The live nested-tab and cleanup sequence above exercised both.

## What remains before a full automatic campaign

The source audit currently lists 24 objectives: nine partial Story paths,
eight CTF or specialist paths without an integrated Story lifecycle, and
seven without challenge adapters. The two new bonus objectives were solved
in this rehearsal but do not yet have unattended specialists. No complete
fresh-player Story Mode run has been recorded. The `/play-story` command can
use the external writeups to bridge missing adapters through OpenCode, but
its end-to-end success remains unverified. A fresh run must prove navigation,
technical acceptance, NPC return and badge completion for every objective,
then the endgame, without borrowing prior completion markers.

The 21 December session used the OpenCode CLI. It did not open the OpenCode
desktop GUI. The prompt requires concise British English narration before
each journey and challenge attempt so a reviewer can follow future runs in
the chosen OpenCode interface.
