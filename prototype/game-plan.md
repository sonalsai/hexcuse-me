# Game plan (codename DIBS)

**Pick a hex, solve its puzzle, own it. If someone else wants the same hex, the first to solve it gets it.**

Status: from a five-agent debate. Steps 1 and 2 of the build order (puzzles, and a match against bots) are built as a prototype in `prototype/`; the rest is not started.

## The rules

| Part | Rule |
|---|---|
| Match | 4 players, everyone for themselves, 3 minutes, 37 hexes |
| Start | Each player has one star base that can't be captured. Bases sit on four of the six corners, in two facing pairs, so every seat is equally good |
| Picking | Only hexes touching your connected territory. An icon shows the puzzle type before you commit |
| Claiming an empty hex | Solve its puzzle within 10 seconds. A wrong answer freezes you for 2 seconds |
| Same hex, two players | Both get the identical puzzle. First correct answer takes it |
| Losing that race | If you still finish within 3 seconds, your next steal gets 1.5 extra seconds. Otherwise nothing |
| Stealing | Same puzzle type, fresh puzzle. The owner gets a 1.5-second "Defend" call |
| Owner defends | Live duel: same puzzle, same start, first correct answer wins the hex |
| Owner ignores it | The attacker must beat a countdown: 6 seconds on a freshly taken hex, loosening to 10 seconds over 40 seconds |
| After a steal or defence | The hex is shielded for 8 seconds |
| Cut-off land | Hexes no longer connected to your base go dark and score zero. Reconnect them and they count again |
| Bridge warning | A hex whose loss would cut off 3 or more others is visibly cracked |
| Winning | Most connected hexes at the end. The centre diamond counts as 3 |

## The first five puzzles

All are wordless, work by tap or mouse, are generated so they never run out, and are checked by the server.

| Puzzle | What you do |
|---|---|
| Odd Hex | Tap the one mirrored shape out of 12 |
| Exact Sum | Pick 3 of 6 dice that add up to the target |
| Tap in Order | Tap scattered dot-numbers from low to high |
| Echo | Repeat a pattern of 4 flashes |
| Pipe Turn | Rotate 5 pipes to connect the two ends |

Target: about 5 seconds each.

## What the 3D is for

- **Height shows how hard a hex is to steal.** Fresh captures stand tall and slowly sink as their countdown loosens.
- **Cut-off land goes dark**, and bridges show cracks.
- Fixed, tilted camera. Puzzles are drawn flat on top so they stay readable on a phone.

## How the debate went

| Question | Arcade Purist | Strategist | Challenge Designer | Tech Lead | Skeptic | Result |
|---|---|---|---|---|---|---|
| Stealing | Live duel | Beat the clock | Hybrid | Beat the clock | Hybrid | Hybrid (judge's ruling) |
| Tasks | Fast puzzles | Puzzles | Puzzles | Puzzles | Puzzles | Puzzles, 5-0 |
| Teams | Solo | Solo | Solo | Solo | Solo | Solo, 5-0 |
| Size | 4 on 37 | 4 on 37 | 4 on 37 | 4 on 37 | 3 on 19 | 4 on 37, 4-1 |
| Length | 2 min | 3 min | 3 min | 3 min | 3 min | 3 min, 4-1 |
| Cut-off land | Free to grab after 5s | 10s grace, then unlocked | Zero until reconnected | Zero until reconnected | Zero until reconnected | Zero until reconnected, 3-2 |
| Race loser | Nothing | Small bonus | Small bonus | Small bonus | Small bonus | Small bonus, 4-1 |
| Name | DIBS | HEXLOCK | DIBS | DIBS | HEXLOCK | DIBS, 3-2, but taken |

### Judge's calls (not voted for)

1. **Hybrid stealing, with defending optional.** You asked for players racing on the same tile, and pure beat-the-clock loses that. Forced duels would interrupt the leader constantly, so the owner may ignore the call.
2. **A fixed countdown, not the owner's recorded time.** Two fresh puzzles are never equally hard, so comparing stopwatch times would feel like bad luck.
3. **Same type, fresh puzzle** when stealing. With the identical puzzle, a former owner could retake the hex from memory.
4. **Tap in Order replaces Shell Shuffle.** Watching the shuffle takes everyone the same time, so a race would come down to one tap and the better connection.
5. **No special rule against the leader.** The simulated matches were already close.

## Simulation check

200 simulated matches per setup, with simple computer players choosing hexes mostly at random, typical solve time 5 seconds, and owners answering 35% of steals. It left out the diamond and the race-loser bonus. Treat it as a sanity check, not proof.

| Setup | Board full at | Races for empty hexes | Live duels | Lead changes |
|---|---|---|---|---|
| **4 players, 37 hexes, 3 min** | 1:52 | 6 | 13 | 7 |
| Owners never defend | 1:40 | 7 | 0 | 9 |
| 4 players, 61 hexes, 3 min | 2:53 | 4 | 7 | 5 |
| 4 players, 37 hexes, 2 min | 1:45 | 5 | 6 | 4 |
| 3 players, 19 hexes, 3 min | 1:08 | 5 | 12 | 7 |

- The biggest single cut in a match averaged about 6 hexes, which could sting for beginners.
- A player who solves 20% faster finished first (ties included) in 44% of matches, against 28% when everyone is equal. A player who is 40% slower did so in only 8%.

## How to build it

- **Board:** Three.js. **Menus and puzzles:** React.
- **Matches:** Cloudflare Durable Objects, one per match, acting as the referee. The free plan includes 100,000 requests and 13,000 GB-seconds a day ([pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)), which works out at roughly 480 matches a day.
- **Who finished first:** the server decides, crediting each player's measured lag up to 200 ms.
- **Empty lobby:** clearly labelled bots fill empty seats within 5 seconds. No account needed.

### Order, each step playable

1. **Puzzles only,** against a timer. Are they fun, and do they take about 5 seconds?
2. **Flat board against bots,** in the browser with no server. Do people ask for a rematch? If not, stop and fix it here.
3. **Private match by link.** Does the timing feel fair with real lag?
4. **3D board.** Is it smooth on a mid-range phone?
5. **Public quick play,** with bots and reconnecting.
6. **Daily board,** the same for everyone, with a result to share.

### Left out of version 1

Accounts, rankings, chat, teams, power-ups, move limits, extra maps, cosmetics.

## Main risks

1. **Puzzles get boring.** The Arcade Purist, Tech Lead and Skeptic all raised this. Step 1 tests it before anything else is built.
2. **Fast solvers win too often.** Matching players by skill needs a crowd you won't have at first.
3. **Scripts can solve puzzles.** Checking answers proves they are right, not that a human gave them, so no rankings or prizes in version 1.
4. **The name.** Dibs is already [a tile game](https://apps.apple.com/app/id849316734) and Hexlock is already [a puzzle game](https://apps.apple.com/us/app/hexlock/id1466702290) in the App Store. A new name is needed before launch.

## Similar games found

- [Triviador](https://apps.apple.com/us/app/triviador/id1520397866): trivia conquest, so the trivia version of this idea exists.
- [Hexanaut.io](https://coolmathgames.com/0-hexanaut-io): hex land-grab by movement, with no tasks.
- [Buzzwords](https://chuckdries.itch.io/buzzwords): capture hexes by spelling.

A handful of searches found no version with quick puzzle races. That doesn't prove there isn't one.
