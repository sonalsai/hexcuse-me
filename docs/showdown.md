# Showdown: a two-player mode

**Both players secretly tap one hex. Both taps are revealed together. After 15 turns, most land wins.**

Status: designed, not built. The rules come from the owner's "Tile Capturing Mode" draft, a seven-agent debate and simulated matches. The other modes stay exactly as they are.

## The rules

The hex you tap is the action, so there are no action buttons:

| You tap | Action | What happens |
|---|---|---|
| An empty hex touching your land | **Attack** | You take it |
| Any enemy hex, near or far | **Steal** | You take it. If they Defended, you lose your newest hex to them instead |
| Any hex of your own | **Defend** | All your land is safe this turn |

| Part | Rule |
|---|---|
| Board | The same 37 hexes. Star bases in the left and right corners, each with the two hexes beside it on the edge. Bases can't be taken |
| Turn | Up to 10 seconds to tap. One tap is final. The reveal starts as soon as both have tapped and lasts 3 seconds |
| Both tap the same empty hex | Whoever tapped first gets it, as in the main game |
| No tap in time | You do nothing that turn |
| Newest hex | The one you gained most recently and still own. Starting hexes count as the oldest. With only a base left, you lose nothing |
| Score | 1 for each hex, 3 for the centre. All land counts, even if it isn't joined to your base |
| End | After 15 turns, at most 3 min 15 s. Most points wins, equal is a draw |
| Ways to play | Against the computer, or a friend by private link |

Both taps are judged on the board as it stood when the turn began, so losing a hex this turn never cancels your own move.

### Every possible turn

| You \ Them | Attack | Steal | Defend |
|---|---|---|---|
| **Attack** | Both take. Same hex: first tap | Both take | You take |
| **Steal** | Both take | Both take | They get your newest hex |
| **Defend** | They take | You get their newest hex | Nothing |

Counting hexes, Steal gains on Attack by 1, Attack gains on Defend by 1, and Defend gains on Steal by 2. Nobody has to learn that: it follows from what each action does.

## What the player sees

- Three lines at the top: "Empty hex: take it. Their hex: steal it. Your hex: defend."
- Hexes you can tap are lit. Puzzle icons are hidden, and the menu says "No puzzles, just bluffing".
- After your tap: "Waiting for Sam". Nothing says whether Sam has tapped until you have.
- The reveal marks both hexes and explains itself in one sentence: "You tried to steal, but Sam defended. Sam gets your newest hex."
- Your newest hex carries a pin, so the risk of stealing is always visible.
- The last few actions of both players stay on screen, so there are habits to read.

## The computer

It chooses when the turn starts, before you tap, so it can't react to you. Its tap lands 2 to 6 seconds in.

| Level | How it chooses |
|---|---|
| Easy | Picks a favourite action for the match and uses it 60% of the time. Any hex |
| Normal | Favourite action 40% of the time. Good hexes |
| Hard | No favourite. Good hexes |

Otherwise it Attacks half the time, and Steals or Defends a quarter each.

## What changed from the draft

| Draft | Now | Why |
|---|---|---|
| A table decides: Attack beats Steal, Steal beats Defend, Defend beats Attack, same action is a draw | Each action does its own thing | Under the table the best move is always Attack, two Attacks draw, and the board never changes. **The circle now runs the other way round** |
| Attack takes neutral or enemy tiles | Attack is for empty hexes, Steal for enemy hexes | Two ways to take the same hex was the only reason to need action buttons |
| Defend protects one tile and gains nothing | Defend protects all your land and catches thieves | Guessing one hex out of ten rarely works: Steal grew to 79% of all choices |
| "A defended tile cannot be stolen", but Steal beats Defend | A defended hex can't be stolen | The draft said both |
| 9 x 9 squares | Our 37 hexes | 30 turns can't fill 81 squares, they are too small for a thumb, and both boards draw hexes |
| 30 turns, about 6.5 minutes | 15 turns, about 3 | As long as a normal match |
| Ends if someone leaves | The computer takes over the seat | Private matches already do this |

**Left out:** energy, fortified or special tiles, region bonuses, power moves, sudden death, puzzles, Quick play, a daily version, saved history.

## How the debate went

All seven said "ship it, but changed". Round 1 was independent, round 2 answered the others. Round 3 voted again on three points, after testing showed a problem.

| Question | Result | Vote |
|---|---|---|
| What decides a turn | The hexes, not the table | 7-0 |
| Taking enemy land | Only Steal | 7-0 |
| Defend | Protects all your land | 7-0 |
| A caught thief | Loses their newest hex to the defender | 7-0 |
| Centre | Worth 3 | 7-0 |
| Cut-off land | Counts as normal | 4-3, then 7-0 |
| Both tap the same empty hex | First tap gets it | 6-1 (first voted "nobody", 6-1) |
| Choosing | One tap is final | 6-1 |
| Turns | 15 | 6-1 |
| Name | Showdown | 6-1 |
| Time runs out | You do nothing | 5-2 |

The voices were Arcade Purist, Strategist, Challenge Designer, Tech Lead, Skeptic, Player's Advocate and Rules Referee. The computer levels, the hidden "has tapped" state and what happens when someone leaves are judge's calls, not votes.

## Simulation check

Scripted players choosing their best mix, 500 matches a row. A coin flip stands in for "who tapped first". A sanity check, not proof: no real person has played it.

| Setup | Attack / Steal / Defend | Draws | Turns where nothing moves | Still for 3+ turns in a row | Behind at half-time, still won |
|---|---|---|---|---|---|
| **Final rules** | 45 / 19 / 36 | 8% | 1.6 of 15 | 2% of matches | 29% |
| Same empty hex: nobody gets it | 57 / 16 / 27 | 21% | 4.5 of 15 | 30% of matches | 21% |
| Cut-off land scores zero | 37 / 23 / 41 | 6% | 3.1 of 15 | 22% of matches | 17% |

- **No single plan works.** Always Attack, always Steal and always Defend each lost practically all of 600 matches to someone who reads habits.
- **Reading the computer pays.** That same player wins 86% on Easy, 77% on Normal and 59% on Hard. Someone tapping good hexes without reading wins 58%, 49% and 47%.

## Main risks

1. **It feels like luck.** Most early matches will be against the computer, so its habit and the list of recent actions matter most.
2. **A careful player feels Defend is wasted**, because it does nothing unless they Steal.
3. **First tap rewards rushing**, and a faster connection wins a close call. The Strategist wanted the player who is behind to get the hex instead.
4. **Mis-taps on phones**, since one tap is final. The Player's Advocate wanted a lock button. Add one if real players mis-tap.

## What it takes to build

About 200 lines plus 70 of tests, by the Tech Lead's estimate.

| File | Change |
|---|---|
| `shared/showdown.ts` (new) | Turns, taps, the reveal, scoring and the computer. Builds on `Game` in `rules.ts` for the board |
| `shared/net.ts`, `server/room.ts`, `server/index.ts` | A two-seat room and one new message: `tap { turn, tile }` |
| `web/match.ts`, `web/online.ts`, `web/App.tsx`, `web/Pages.tsx` | The menu button, the turn clock, the reveal and How to play |
| `web/board.ts`, `web/board3d.ts` | Two pawns instead of four, the pin, no puzzle icons |

Watch for:

- **Secrecy.** The room sends nothing about a tap until the reveal. It can't be stored as a `Contest` or sent as an event, because both go to every player.
- **Late taps.** Each tap carries its turn number, so one that arrives late can't count for the next turn.
- **Four seats are assumed** in `Room` and in the 3D board's pawns, and a 180-second clock in `Match`.
- **Old messages.** A Showdown room must ignore `pick`, `answer` and `defend`, or an altered browser could win land by puzzle.
