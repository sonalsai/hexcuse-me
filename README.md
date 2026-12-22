# Hexcuse Me

Pick a hex, solve its puzzle, own it. Four players, three minutes, most land wins.

Press **Quick play** to meet whoever is online, **Play with friends** to send a link, or **Play computers**. The **Daily board** is the same for everyone each day, and your first try is scored. The build plan is in [docs/plan.md](docs/plan.md). The rules and the reasons behind them are in [docs/game-plan.md](docs/game-plan.md).

## Run it

Needs Node 22.19 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5180. To try a match with friends on your own, open its link in a second tab: each tab is a separate player.

| Command | What it does |
|---|---|
| `npm test` | Checks the rules, the match logic and the match rooms |
| `npm run build` | Checks types and builds the site |
| `npm run preview` | Serves that build |
| `npm run deploy` | Tests, builds and puts it online with Cloudflare. Run `npx cf auth login` once first |

## Where things are

- `shared/`: rules, puzzles and bots, with no screen code. Tuning lives in `RULES` and `BOTS` at the top of `rules.ts`.
- `server/`: the match rooms. `room.ts` is one room, `queue.ts` picks the room for quick play, `daily.ts` picks the day's board, and `index.ts` connects them to Cloudflare.
- `web/`: the website. `online.ts` talks to the room, `match.ts` runs a match, `board3d.ts` draws the board (`board.ts` is the flat backup), `history.ts` and `daily.ts` keep your results in the browser, and `App.tsx`, `Pages.tsx` and `Puzzle.tsx` are the screens.
