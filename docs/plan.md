# Hexcuse Me: plan

> **For agentic workers:** use superpowers:executing-plans to work through a part task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** a website where four players race to own hexes by solving quick picture puzzles.

**Architecture:** the browser draws the game and sends taps. The rules live in `shared/` and never touch the screen, so the same code runs in the browser (against bots) and in a match room on the server (against people). One Cloudflare Worker serves the page and, from part 2, the match rooms.

**Tech stack:** TypeScript, React, Vite, Vitest, Cloudflare Workers. Durable Objects join in part 2 and Three.js in part 3.

**Spec:** [game-plan.md](game-plan.md) holds the rules. The approved prototype sets how part 1 looks and plays.

## The parts

Each part ends with something you can play.

| Part | What you get | Status |
|---|---|---|
| **1. Website** | The prototype as a real website, against bots | **Built** |
| 2. Private match | Send a link, play friends. Bots fill empty seats | Next |
| 3. 3D board | The same board in Three.js | |
| 4. Quick play | One button to join strangers, and reconnecting | |
| 5. Daily board | The same board for everyone each day, with a result to share. Needs a small database (D1) | |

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
| `web/board.ts` | Draws the board every frame. Part 3 replaces this file |
| `web/Puzzle.tsx` | The five puzzles on screen |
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

## Part 2: private match by link (next)

A match room is one Durable Object, named after the code in the link. It runs `Game` and is the only one who decides anything.

**Joining:** you press "Play with friends", get a link, and share it. Whoever made the room presses Start. Bots take the empty seats.

### What the browser and the room say to each other

Short JSON messages over one WebSocket.

| Browser sends | Meaning |
|---|---|
| `join { id }` | `id` is random and kept in the browser, so you get your own seat back after a drop |
| `start` | Only from whoever made the room |
| `pick { tile }` | I want this hex |
| `answer { contest, answer }` | My answer so far |
| `defend { contest }` | I'll defend it |
| `leave` | I give up on this puzzle |
| `pong { n }` | Reply to `ping`, used to measure lag |

| Room sends | Meaning |
|---|---|
| `lobby { seats, you }` | Who is here, and which seat is yours |
| `state { time, tiles, players, contests }` | The whole board, after every change. It is small, so sending all of it is simpler than sending differences |
| `puzzle { contest, kind, puzzle, start, end }` | Your puzzle. Rivals on the same hex get the same one |
| `verdict { contest, result, frozenUntil }` | Right, fine so far, or wrong |
| `event { … }` | Something to announce: taken, defended, under attack |
| `over { ranking }` | Final scores |
| `ping { n }` | Measures lag |

### Decisions

- **Who was first:** the room credits each player's measured lag, up to 200 ms, and waits that long before naming a winner.
- **Bad messages:** the room checks the size and shape of everything it receives, and drops what doesn't fit. Browsers can be tampered with.
- **Someone drops out:** a bot plays their seat until they return.
- **The room crashes:** that match is lost. Fine for three minutes.
- **Saved data:** none.

### Tasks

1. Room with `join`, `start` and `state`, tested with Vitest's Cloudflare support.
2. `pick`, `answer`, `defend` and `leave`, with message checks and the 200 ms wait.
3. The website plays through a room: lobby, link, and the existing screens fed by `state`.
4. Dropping out and coming back.
5. Play it with real friends on real connections. Does the timing feel fair?
