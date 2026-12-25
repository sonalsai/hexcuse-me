# Hexcuse Me: plan

> **For agentic workers:** use superpowers:executing-plans to work through a part task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a website where four players race to own hexes by solving quick picture puzzles.

**Architecture:** the browser draws the game and sends taps. The rules live in `shared/` and never touch the screen, so the same code runs in the browser (against bots) and in a match room on the server (against people). One Cloudflare Worker serves the page and, from part 2, the match rooms.

**Tech stack:** TypeScript, React, Vite, Vitest, Cloudflare Workers. Durable Objects run the match rooms. Three.js draws the 3D board.

**Spec:** [game-plan.md](game-plan.md) holds the rules. The approved prototype sets how part 1 looks and plays.

## The parts

Each part ends with something you can play.

| Part | What you get | Status |
|---|---|---|
| **1. Website** | The prototype as a real website, against bots | **Built** |
| **2. Private match** | Send a link, play friends. Bots fill empty seats | **Built** |
| **3. 3D board and screens** | The same board in 3D, a dashboard, How to play and Settings | **Built** |
| **4. Quick play** | One button to join strangers | **Built** |
| **5. Daily board** | The same board for everyone each day, with a result to share | **Built** |
| **6. Showdown** | A two-player mode with secret taps instead of puzzles. Rules in [showdown.md](showdown.md) | Designed |

Before a public launch: a trademark check on the name, and a custom domain.

## Rules for every part

- Free Cloudflare plan and a free `workers.dev` address for now.
- No accounts, rankings, chat or prizes in version 1.
- Everything worth tuning stays in `RULES` and `BOTS` in `shared/rules.ts`.
- Works by mouse, touch and keyboard, and respects "reduce motion".
- Nothing is added before the part that needs it.

---

## Part 1: the website

**Files**

| File | Job |
|---|---|
| `shared/rules.ts` | Rules, puzzles and bots. No screen code |
| `web/match.ts` | Runs one player's match: clock, input, messages, sounds. No React |
| `web/board.ts` | Draws the flat board every frame. Since part 3 it is the backup |
| `web/Puzzle.tsx` | The puzzles on screen |
| `web/App.tsx` | Header, scores, menu, practice, puzzle panel, results |
| `web/sound.ts`, `web/icons.tsx`, `web/style.css` | Beeps, icons, looks |

### Review focus

What could go wrong that the prototype never had to face:

1. A saved difficulty that isn't valid would leave the bots unable to finish a puzzle. Expect: fall back to Easy.
2. Browser storage is blocked (private windows). Expect: the game still starts.
3. The tab is hidden during a match. Expect: it pauses and the clock doesn't jump.
4. A second tap after a puzzle is already solved. Expect: ignored, counted once.
5. First place is tied. Expect: "A tie for first place", not "You win!".

### Task 1: rules

**Produces:** `RULES`, `BOTS`, `PUZZLES`, `NAMES`, `flow(pipe, turns)`, `rngFrom(seed)`, `class Game({ seed, level, humans })` with `pick(seat, key)`, `answer(seat, answer)`, `defend(seat, contest)`, `leave(seat)`, `calls(seat)`, `tick(seconds)`, `ranking()`, `events`.

- [x] Move the prototype's checks to `shared/rules.test.ts`, and add two humans racing for one hex: the second solver is offered the 3-second bonus.
- [x] Write `shared/rules.ts`. One change from the prototype: `human: number` becomes `humans: number[]`.
- [x] Compare with the prototype: the same seeds must give identical matches from start to finish.

### Task 2: one player's match

**Consumes:** `Game`. **Produces:** `class Match` with `mode`, `paused`, `last`, `level`, `game`, `start()`, `menu()`, `practice(kind)`, `act(key)`, `defend()`, `leave()`, `submit(answer)`, `setPause(on)`, `step(seconds)`, `result()`, `subscribe(fn)`, `onFrame(fn)`.

- [x] Test each line of the review focus in `web/match.test.ts`.
- [x] Write `web/match.ts`. React is told only when something it shows has changed. Countdown bars move through `onFrame`.

### Task 3: screens

- [x] Write the board, puzzles, and screens with the prototype's styles, wording and layout. The name changes to Hexcuse Me.
- [x] Compare side by side with the prototype: menu, practice (all five puzzles), match, duel, pause, results. Desktop and phone.

### Task 4: ready to deploy

- [x] `cloudflare.config.ts` serves the built page from one Worker.
- [x] `npm test`, `npm run build` and `npx cf deploy --dry-run` pass.
- [ ] `npm run deploy`. This needs your Cloudflare login, so it is yours to run.

---

## Part 2: private match by link

A match room is one Durable Object, named after the code in the link (`/#abc234`). It runs `Game` and is the only one who decides anything.

**Joining:** press "Play with friends", copy the link and send it. Whoever has been in the room longest presses Start. Bots take the empty seats, and a friend who arrives late takes over a bot.

**Room settings:** the host chooses 2, 3, 4 or 5 players, 19, 37 or 61 hexes, 1, 2, 3 or 5 minutes, which puzzles are in, how hard they are, how good the computers are, and for each empty slot whether a computer plays it or it stays free. A friend who joins gets a free slot first, and then takes over from a computer. Friends see every change as it happens. The browser remembers the last choice for the next room. It takes two players to start, people or computers. A free slot's corner stays empty until someone takes it. With every computer off, whoever drops out keeps their land but stands still. The number of players can't go below the number of people in the room, and whoever loses their slot moves to a free one. Matches with a different size, time, puzzles or difficulty, or any number of players but four, don't count towards your best score.

**Tutorial:** added on 25 December 2026, because some players said they didn't understand the game. It's optional: a button on Home until you've finished a match or the tutorial, always on How to play, a link for newcomers waiting in a friends' room, and its own address, `/#tutorial`.

- **Four steps:** take a hex, take one more, steal from Ruby, defend. They run on the real game rules with a 19-hex board and no match clock. `web/tutorial.ts` moves Ruby, and only when a step needs it.
- **No way to fail:** 30 seconds for each puzzle, and Defend waits until it's pressed. Out of time, or left a puzzle? The step just starts again. Ruby never wins.
- **Not a match:** nothing goes into the results or the best score.
- **In every match:** the puzzle's instruction now stays on screen in a race, a steal or a duel. Before, "Steal from Ruby" took its place, so newcomers had to guess what to do.

**Seven puzzles:** Fly Away and Butterfly joined the first five on 22 December 2026. Five agents, each with a different job (racing, kinds of thinking, phones and accessibility, fairness, a bored first-time player), proposed nine puzzles, argued about them and voted: Fly Away 14 points, Butterfly 8, Twin Drop 3, Scales 3, Gem Hunt 2. What they insisted on:

- **Fly Away:** clear a 3 by 4 grid of arrows, each leaving only if nothing is in its way. 5, 7 or 8 arrows. At most two are free at the start, or tapping anything would work too often (23% on six arrows without that rule, about 2% on Normal with it). Every order that keeps going works, so there are no dead ends. A blocked tap shows which arrow was in the way.
- **Butterfly:** put the left wing's spots on the right wing. 3, 4 or 5 spots to place. One is given, off the middle column, to show that the wing is turned over and not copied, and a pattern that looks the same both ways never comes up. It's only checked once every spot is down, so tapping about tells you nothing. A blind guess is 1 in 70 on Normal.
- **Turned down:** Scales (too close to Tap in Order), Gem Hunt (too slow to understand during a 6-second steal), Twin Drop (tiles move under your thumb), Full Hex (too close to Exact Sum), and sticks, trails and bouncing balls.

**Five players:** a hex board has six corners, and with five of them taken the two players beside the empty one scored 15% more. So five players start spread out round the edge instead, not in the corners. The places for each size were chosen by playing thousands of matches between computers: every seat scores the same to within half a point. The fifth player is Rose, in pink.

**Difficulty:** easy, normal or hard. Every other match uses normal.

| Puzzle | Easy | Normal | Hard |
|---|---|---|---|
| Odd Hex | Shapes nearly upright | Shapes leaning | Shapes turned up to 90 degrees |
| Exact Sum | Dice up to 4, many answers | Dice up to 6 | Up to 9 dots, one or two answers |
| Tap in Order | 1 to 6 dots | 1 to 9 dots | 1 to 9 dots, scattered |
| Echo | 3 flashes | 4 | 5 |
| Pipe Turn | 4 pipes | 5 | 7 |

Computers take 25% less time on easy puzzles and 20% more on hard ones.

**Names:** asked for once, before anything else, and kept in the browser. The room cleans them and cuts them to 12 characters.

**Files**

| File | Job |
|---|---|
| `shared/net.ts` | The messages: their shapes, checking what browsers send, and packing the board for each seat |
| `server/room.ts` | One room: seats, clock, lag, dropouts. Knows nothing about Cloudflare, so tests run it anywhere |
| `server/index.ts` | Cloudflare's side: finds the room and connects the browser |
| `web/online.ts` | The browser's end: connects, answers pings, reconnects |
| `web/match.ts` | Plays through a room or against bots. The screens can't tell the difference |

### What the browser and the room say to each other

Short JSON messages over one WebSocket.

| Browser sends | Meaning |
|---|---|
| `join { id, name, setup }` | `id` is random and kept by the tab, so you get your own seat back after a drop. `setup` is what you chose last time, used if you're the first one in |
| `setup { setup }` | Only from the host, before a match: `players`, `radius`, `seconds`, `kinds`, `puzzles`, `bots`, `level` |
| `start` | Only from the host |
| `pick { tile }` | I want this hex |
| `answer { contest, answer }` | My answer so far. Rivals see how far along you are |
| `defend { contest }` | I'll defend it |
| `leave` | I give up on this puzzle |
| `pong { n }` | Reply to `ping`, used to measure lag |

| Room sends | Meaning |
|---|---|
| `lobby { seats, names, you, host, playing, setup }` | Who is here, which seat is yours, who can press Start, and the room's settings |
| `state { match, t, over, tiles, players, contests, late, events }` | The whole board, after every change and once a second. About 4 KB. You only get the puzzles you're on |
| `ping { n }` | Every 2 seconds. Measures lag, and shows the line is alive |

The first plan had separate `puzzle`, `verdict` and `over` messages. The puzzle and the ending now travel inside `state`. The verdict isn't sent at all: your browser judges your answer at once, so there's no wait, and the room judges it again to decide who gets the hex.

### Decisions

- **Who was first:** the room takes each player's measured lag off their time, up to 200 ms, and waits that long before naming a winner if someone else could still have been first (`RULES.lag`).
- **Bad messages:** the room checks the size and shape of everything it receives, drops what doesn't fit, and listens to at most 40 messages a second from one person.
- **Someone drops out:** a bot plays their seat until they return. A phone that goes silent counts as gone after 8 seconds.
- **Forgotten rooms:** a lobby closes after 10 minutes, and a match with nobody watching after 30 seconds, so they don't eat into the free plan.
- **The room crashes, or a new version is deployed:** that match is lost. Fine for three minutes.
- **Saved data:** none on the server.
- **Known limit:** a tampered browser can solve puzzles by itself, because it has to be sent the puzzle to show it. Fine between friends. For strangers, see part 4.

### Tasks

- [x] The rules forgive lag, show people's progress, and swap a person for a bot. Solo play is still identical to the prototype.
- [x] The room, its message checks, and its tests with fake lag, dropouts and tampered messages.
- [x] The website plays through a room: link, lobby, and the existing screens.
- [x] Three automated players with different lag finish a whole match on Cloudflare's own server code, one dropping out and returning.
- [ ] Play it with real friends on real connections. Does the timing feel fair? This needs it online first.

---

## Part 3: 3D board and screens

Three.js loads after the page appears. The flat board shows until it is ready, and stays if 3D can't run, crashes, or is switched off in Settings. The rules and the match rooms didn't change.

**Files**

| File | Job |
|---|---|
| `web/board3d.ts` | The 3D board: hexes, pawns, light, camera, and an invisible button over every hex |
| `web/board.ts` | The flat board, and `look()`, which tells both boards what to show |
| `web/Pages.tsx` | Dashboard, How to play, Settings |
| `web/history.ts` | Your past matches, kept in your browser |

### Decisions

- **Picking a hex:** every hex has a real button lying over it, so touch, keyboard and screen readers work the same on both boards.
- **Phones:** the camera sits higher and closer, so hexes are easier to tap. On a 360 by 640 phone they are about 48 pixels wide near you and 37 by 30 at the far edge. If frames come slowly, the board drops its sharpness, then its shadows, by itself.
- **Addresses:** `/#how`, `/#settings` and `/#practice` are screens, and a 6-character code is a room. The browser's Back button works.
- **Your results:** the last 200 matches, in your browser only. Clearing the browser or switching device loses them. Accounts are the fix if that starts to matter.

### Tasks

- [x] 3D board with the same information as the flat one: height, shields, weak links, cut-off land, seconds to steal.
- [x] Dashboard with wins, best score, puzzle speeds and recent matches, and a short guide for first-time visitors.
- [x] How to play and Settings. New looks for practice, lobby and results.
- [x] Checked at 1200, 375 and 360 pixels wide, by click and keyboard, with a forced 3D crash, and online with two players.
- [ ] Try it on real phones, and in Safari and Firefox.

---

## Part 4: quick play

One button puts you in a match with whoever is online. No link, no name, no account: strangers see each other only as Yellow, Ruby, Cobalt and Jade. The rules of the game didn't change.

**Files**

| File | Job |
|---|---|
| `server/queue.ts` | The matchmaker: sends everyone who asks to the room that is filling up |
| `server/room.ts` | The same rooms, with a quick mode: no host, starts by itself |
| `server/index.ts` | `/quick` asks the matchmaker, `/quick/<code>` connects to a quick room |
| `web/online.ts` | `quickPlay()` asks for a room, and asks again if it filled up on the way |

### Decisions

- **When it starts:** 12 seconds after the first person arrives, or 1.5 seconds after the fourth. Computers at Normal level take the empty seats.
- **Late joiners:** for the first 45 seconds of a match, newcomers take over a computer's seat. After that they get a new room.
- **Kept apart from friends:** a quick room and a private room with the same code are different rooms, so strangers can't land in a private match.
- **Dropping out:** your seat stays yours until the match ends, and a reload brings you back to it. A computer plays meanwhile.
- **Going idle:** after 30 seconds without a tap, a computer plays for you until you press "I'm back". If you never do, the match isn't saved to your results.
- **Cheats:** five solves in a row averaging under one second gets you removed. Lag can only make you look slower, so a bad connection can't trigger it.
- **Known limit:** a program that waits a little before each answer still gets through, and someone removed can press Quick play again. Fine with no prizes or rankings. Think about it again before adding either.
- **Known limit:** there is one matchmaker for the whole world, so players far apart can meet. Splitting it by continent is a small change, worth doing once enough people play.

The numbers are in `LIMITS` at the top of `server/room.ts`.

### Tasks

- [x] The matchmaker and quick rooms, with tests for four strangers, a crowd of 23 at once, late joiners, dropouts and full rooms.
- [x] Idle players and the cheat check, with a test that a very quick person isn't removed.
- [x] The button, the waiting screen, and Play again finding a new match.
- [x] Seven automated players through Cloudflare's own server code: two rooms, a late joiner, a reload and an idle player.
- [ ] Try it with real strangers on real connections. This needs it online first.

---

## Part 5: daily board

One match a day, the same for everyone: same layout, same puzzle on each hex, same three computers on Normal. The first try each day is scored, then compared with everyone else's.

**Files**

| File | Job |
|---|---|
| `server/daily.ts` | Which match a day gets, and how a score compares |
| `server/room.ts` | The same rooms, with a daily mode: one person, starts at once, tells Cloudflare's side the score |
| `server/index.ts` | `/daily/<player>` connects to your own room, `/daily/<day>/<score>` says how a score compares |
| `web/daily.ts` | Today's try, the streak, and the text to share |

### Decisions

- **Same puzzles for everyone:** each hex draws its puzzles from the board and the hex alone, not from the order people play in. This applies to every match.
- **When it changes:** midnight UTC, at the same moment everywhere. Board 1 is 22 December 2026 (`dayOf` in `shared/net.ts`). Move that date to restart the count at launch.
- **One scored try:** it is spent when the match starts, so leaving a bad one doesn't buy another go. Later tries are for fun.
- **Interruptions:** the match keeps running for its full 3 minutes with a computer in your seat, and you can come back to it. If you aren't there at the end, there is no score.
- **Who you are:** a random code kept in your browser. No name, no email, no account.
- **What the server keeps:** for each day, how many people got each score. For each player code, the last day played. The rooms' own built-in storage does this, so there is no separate D1 database to set up.
- **Sharing:** the text has the day, your place, score and streak, and the final board as coloured dots. It shows who ended up with which hex, and no puzzles.
- **Known limit:** clearing your browser, or using another one, gives you a fresh first try. Fine with no prizes. Accounts are the fix if that starts to matter.
- **Known limit:** your streak and last result live in your browser only, like the rest of your results.

### Tasks

- [x] The same match for everyone, with tests that playing in a different order changes nothing.
- [x] One scored try, with tests for reloads, a second tab, a long phone call, and a match left to a computer.
- [x] The daily screen, the button on the home page, the streak and the share text.
- [x] Four automated players through a full match on Cloudflare's own server code.
- [ ] See a real day change once it's online, and try the share button on real phones.
