# Hexcuse Me

Pick a hex, solve its puzzle, own it. Four players, three minutes, most land wins.

Right now you play against bots. Playing friends by link comes next: see [docs/plan.md](docs/plan.md). The rules and the reasons behind them are in [docs/game-plan.md](docs/game-plan.md).

## Run it

Needs Node 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5180.

| Command | What it does |
|---|---|
| `npm test` | Checks the rules and the match logic |
| `npm run build` | Checks types and builds the site |
| `npm run preview` | Serves that build |
| `npm run deploy` | Tests, builds and puts it online with Cloudflare. Run `npx cf auth login` once first |

## Where things are

- `shared/`: rules, puzzles and bots, with no screen code. Tuning lives in `RULES` and `BOTS` at the top of `rules.ts`.
- `web/`: the website. `match.ts` runs a match, `board.ts` draws the board, and `App.tsx` and `Puzzle.tsx` are the screens.
