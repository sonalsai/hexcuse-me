<div align="center">

# Hexcuse Me

**A polite name for a rude little game about stealing your friends' land.**

Pick a hex. Solve its puzzle. Own it. Apologise to nobody.

### [Play it now](https://hexcuse-me.sonalsai.workers.dev)

No download. No account. No excuse.

<a href="https://hexcuse-me.sonalsai.workers.dev"><img src="docs/images/match.webp" alt="A match in progress on a 3D board of coloured hexes. Yellow is stealing a hex from Ruby by solving a Butterfly puzzle." width="900"></a>

*Yellow, seen here "borrowing" a hex from Ruby.*

</div>

## How do I say it?

Like "excuse me", but with an H at the front and no intention of actually moving.

## How it works

You get one star, three minutes and a questionable sense of ownership.

1. **Pick** a hex touching your land.
2. **Solve** its little picture puzzle within 10 seconds. It's yours now. That's how property works.
3. **Steal** a hex from someone else by solving the puzzle on it. They will take it personally.
4. **Defend** when they come for yours. You have 1.5 seconds to press the button, so maybe don't sip your tea.
5. **Have the most land** when the clock runs out. Be unbearable about it.

Small print that will ruin your day:

- **A wrong answer freezes you for 2 seconds.** That's not long, unless you're the one frozen.
- **Land cut off from your star scores nothing.** One stolen hex can turn your empire into a decoration.
- **The diamond in the middle is worth 3 points.** Everyone knows this. That's the problem.

**Still lost?** Take the [1-minute tutorial](https://hexcuse-me.sonalsai.workers.dev/#tutorial). Ruby promises to go easy on you. It's optional, like stretching.

## The seven puzzles

| Puzzle | What it asks | What really happens |
|---|---|---|
| **Odd Hex** | Tap the mirrored shape | You stare at one letter until it stops looking like a letter |
| **Exact Sum** | Pick 3 dice that make the number | You discover you can't add when someone's watching |
| **Tap in Order** | Tap from fewest dots to most | You forget how counting works |
| **Echo** | Repeat the flashes | You remember all of it except the middle |
| **Pipe Turn** | Turn the pipes to join both ends | You become a plumber, briefly and badly |
| **Fly Away** | Tap arrows with a clear way out | You manage airport traffic with no training |
| **Butterfly** | Make both wings match | You do symmetry homework, but it's a race |

There's a **Practise** page, for people who like to lose in private first.

## Ways to play

| Mode | Who you're up against |
|---|---|
| **Quick play** | Whoever is online. Computers fill the empty seats, and they never say "gg" |
| **Play with friends** | 2 to 5 players and one link. You choose the board size, the time, the puzzles and how hard it all is. You also choose whether you still have friends afterwards |
| **Play computers** | Easy, Normal or Hard. They make mistakes on purpose, to be nice |
| **Daily board** | The same board for everyone, every day. Only your first try counts, so no pressure. (Pressure.) |

## The locals

<img src="docs/images/home.webp" alt="The home page with little pixel creatures wandering across it. A crab being chased by the mouse says: Pick on someone your own pixels!" width="900">

Small pixel creatures live on this website. They don't do anything useful. They don't help you win. Chase one with your mouse and it will complain:

| Local | Last heard shouting |
|---|---|
| **Jelly** | "Ew, you're touching goo!" |
| **Crab** | "Not the butter! NOT THE BUTTER!" |
| **Ghost** | "I'm ghosting you. Literally." |
| **Sprout** | "Go touch OTHER grass!" |
| **Mushroom** | "I'm a fun guy, not a fast guy!" |

You can switch them off in Settings. They'll know.

## Questions nobody asked

**Can I just guess?**
You can. On Normal, tapping at random clears Fly Away without a mistake about 2 times in 100. The other 98 are very funny for everyone else.

**Does it work on my phone?**
Yes. Mouse, touch and keyboard all work, so you can lose in any position.

**My friend stole my hex. Can I report them?**
No. Steal it back like an adult.

**Is it rude to steal from a friend?**
Say the name of the game while you do it. That's the loophole.

## Run it yourself

This part is serious. You need Node 22.19 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5180. To try a match with friends on your own, open its link in a second tab. Each tab is a separate player, so you can finally beat yourself.

| Command | What it does |
|---|---|
| `npm test` | Checks the rules, the match logic and the match rooms |
| `npm run build` | Checks types and builds the site |
| `npm run preview` | Serves that build |
| `npm run deploy` | Tests, builds and puts it online with Cloudflare. Run `npx cf auth login` once first |

## Where things are

Built with TypeScript, React and three.js. It runs on Cloudflare Workers, with a Durable Object for each match room.

- `shared/`: rules, puzzles and bots, with no screen code. Tuning lives in `RULES` and `BOTS` at the top of `rules.ts`. Make the computers cruel if you like.
- `server/`: the match rooms. `room.ts` is one room, `queue.ts` picks the room for quick play, `daily.ts` picks the day's board, and `index.ts` connects them to Cloudflare.
- `web/`: the website. `online.ts` talks to the room, `match.ts` runs a match, `board3d.ts` draws the board (`board.ts` is the flat backup), `history.ts` and `daily.ts` keep your results in the browser, and `App.tsx`, `Pages.tsx` and `Puzzle.tsx` are the screens. `tutorial.ts` is the tutorial, and `creatures.ts` is where the crab lives.
- `docs/`: the [build plan](docs/plan.md), and [the rules with the reasons behind them](docs/game-plan.md).
- `prototype/`: the first version, kept for sentimental reasons.

---

<div align="center">

**No hexes were harmed. Several friendships were.**

[Hexcuse me, I'd like to play](https://hexcuse-me.sonalsai.workers.dev)

</div>
