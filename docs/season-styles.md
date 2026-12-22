# Your season style

We count what turned up in your logs this season. The first matching row wins, so three long shots and five headshots out of ten kills earn Ridge Runner. The two or three numbers on the card come straight from the winning rule. No votes, dice rolls or comparisons with other players.

## What the bars mean

Each bar shows a percentage from 0 to 100. We round to the nearest whole number for display and use the full fraction to pick a style. For example, 59 long shots out of 200 kills displays as 30% but falls just short of Ridge Runner.

| Bar | What we divide | Minimum sample |
| --- | --- | --- |
| PvP | Player kills by all kills | 10 kills |
| Range | Kills from at least 300 metres by all kills | 10 kills |
| Headshots | Headshot kills by all kills | 10 kills |
| Recovery | Recoveries by knockouts | 5 knockouts |
| Night | Seconds played from midnight up to 6 am UTC by all seconds played | 3 hours, 3 active days and 3 sessions |

All kills means player and AI kills together. The night window uses UTC, regardless of your local time or the daylight in game. Active days can be weeks apart. Deaths don't cost you points.

A blank bar means the sample is too small or the counts don't add up. A measured zero shows as zero. If either building count is missing, we skip the building rule and carry on. Only the three time styles need the minimum hours, days and sessions listed above.

## How we pick one

| Code | Name | What earns it | One-liner |
| --- | --- | --- | --- |
| `nail-hoarder` | Nail Hoarder | At least 10 builds and 5 placements | So that's where all the nails went. |
| `ridge-runner` | Ridge Runner | Range at least 30% | Wave back. You might need a scope. |
| `helmet-tester` | Helmet Tester | Headshots at least 50% | Hope they kept the receipt for that helmet. |
| `second-wind` | Second Wind | Recovery at least 80% | Black screen. Quick nap. Back up. |
| `night-shift` | Night Shift | Night at least 60% | Midnight UTC. Plenty of time for one more run. |
| `player-hunter` | Gunfight Magnet | PvP at least 75% | Someone fired a shot and the whole squad showed up. |
| `bot-patrol` | Bot Patrol | PvP at most 25% | The AI put in a transfer request. |
| `mixed-bag` | Mixed Bag | PvP above 25% and below 75% | Player or AI? Check the feed after. |
| `long-haul` | Long Haul | At least 2 hours per session on average | So much for a quick loot run. |
| `regular` | The Regular | At least 5 active days and 5 sessions | The trader knows your order by now. |

If nothing fits yet, show **Not enough yet** with no facts. “Give us a few more runs to go on.”

The [scorer](../src/lib/season-style.ts) returns the code, bars and raw numbers. The page supplies the wording. Run the [tests](../scripts/season-style.test.mjs) with `node --experimental-strip-types --test scripts/season-style.test.mjs`.
