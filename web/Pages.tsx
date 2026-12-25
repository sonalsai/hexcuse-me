// The screens around the match: the dashboard, how to play, and settings.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { NAME, ROOM_CODE, newCode } from '../shared/net.ts';
import { LEVELS, PLAYERS, PUZZLES, RULES, SIZES, TIMES, hexes, type Setup } from '../shared/rules.ts';
import { PLACES, compared, points, share, streak, today, untilNext } from './daily.ts';
import { summary } from './history.ts';
import { Icon } from './icons.tsx';
import type { Match, Page } from './match.ts';
import { soundOn } from './sound.ts';

type M = { m: Match };
const title = (s: string) => s[0].toUpperCase() + s.slice(1);

const TABS: [Page, string, string][] = [
  ['home', 'Home', 'M4 11 12 4l8 7v9h-5v-6H9v6H4z'], ['practice', 'Practise', 'M12 3 20 7.5v9L12 21 4 16.5v-9zM9 12l2.2 2.2L15.5 10'],
  ['how', 'How to play', 'M9 9a3 3 0 1 1 4.5 2.6c-1 .6-1.5 1.2-1.5 2.4M12 17.5h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18'], ['settings', 'Settings', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4'],
];
export const Tabs = ({ page }: { page: Page }) => <nav aria-label="Main">{TABS.map(([to, name, d]) =>
  <a key={to} href={to === 'home' ? '#' : '#' + to} aria-current={to === page ? 'page' : undefined}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>{name}</a>)}</nav>;

export const Levels = ({ m }: M) => <fieldset className="seg"><legend>Computer players</legend><div className="row">{LEVELS.map(l =>
  <label key={l}><input type="radio" name="level" value={l} checked={l === m.level} onChange={() => m.setLevel(l)} /><span>{title(l)}</span></label>)}</div></fieldset>;

export const Tiles = ({ of }: { of: [name: string, value: ReactNode, note?: string][] }) => <dl className="tiles">{of.map(([name, value, note]) => <div key={name}><dt>{name}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}</dl>;

/** My name: asked once before anything else, and kept in Settings. */
export function NameField({ m, first }: M & { first?: boolean }) {
  const [state, setState] = useState<'' | 'wrong' | 'saved'>('');
  const go = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); setState(m.setName(String(new FormData(e.currentTarget).get('name'))) ? 'saved' : 'wrong'); };
  return <form className="join name" onSubmit={go}>
    <label htmlFor="name">Your name</label>
    <div className="row"><input id="name" name="name" defaultValue={m.name} maxLength={NAME} autoComplete="nickname" autoFocus={first} spellCheck={false} enterKeyHint="go" aria-invalid={state === 'wrong'} aria-describedby={state === 'wrong' ? 'name-help' : undefined} onChange={() => setState('')} /><button className={first ? 'go' : 'alt'} type="submit">{first ? 'Let\'s go' : state === 'saved' ? 'Saved' : 'Save'}</button></div>
    {state === 'wrong' && <p id="name-help" role="alert">Use at least one letter or number.</p>}
  </form>;
}

/* ---------- a friends' room ---------- */
interface Option { label: ReactNode; title?: string; on: boolean; off?: boolean; set(): void }   // off: can't be chosen right now
const Setting = ({ name, mine, many, of }: { name: string; mine: boolean; many?: boolean; of: Option[] }) => <div className="seg line" role={many ? 'group' : 'radiogroup'} aria-label={name}><b aria-hidden="true">{name}</b>{of.map((o, i) =>
  <label key={i} title={o.title}><input type={many ? 'checkbox' : 'radio'} name={name} aria-label={o.title} checked={o.on} disabled={!mine || o.off} onChange={o.set} /><span className={o.off ? 'off' : undefined}>{o.label}</span></label>)}</div>;

/** What the host can choose. Friends see the same thing, but can't change it. */
export function RoomSettings({ m, mine }: M & { mine: boolean }) {
  const { seats, setup } = m.online!, s = setup!, set = (part: Partial<Setup>) => () => m.configure(part);
  return <div className="setup">
    <Setting name="Players" mine={mine} of={PLAYERS.map(players => ({ label: players, on: s.players === players, off: mine && players < seats.filter(Boolean).length, set: set({ players }) }))} />
    <Setting name="Hexes" mine={mine} of={SIZES.map(radius => ({ label: hexes(radius), on: s.radius === radius, set: set({ radius }) }))} />
    <Setting name="Minutes" mine={mine} of={TIMES.map(seconds => ({ label: seconds / 60, on: s.seconds === seconds, set: set({ seconds }) }))} />
    <Setting name="Puzzles" mine={mine} many of={PUZZLES.map((z, k) => {
      const kinds = PUZZLES.map((_, i) => i).filter(i => (i === k) !== s.kinds.includes(i));
      return { label: <Icon type={k} />, title: z.name, on: s.kinds.includes(k), set: () => { if (kinds.length) m.configure({ kinds }); } };   // the last one stays on
    })} />
    <Setting name="Difficulty" mine={mine} of={LEVELS.map(puzzles => ({ label: title(puzzles), on: s.puzzles === puzzles, set: set({ puzzles }) }))} />
    {seats.some((here, i) => !here && s.bots[i]) && <Setting name="Computers" mine={mine} of={LEVELS.map(level => ({ label: title(level), on: s.level === level, set: set({ level }) }))} />}
  </div>;
}

/** Average solve time for each puzzle. Shorter bars are faster. Puzzles never solved say `none`, or are left out. */
export function Speeds({ of, none }: { of: (number | null)[]; none?: string }) {
  const top = Math.max(...of.map(s => s ?? 0));
  return <ul className="speeds">{of.map((s, i) => (s !== null || none) && <li key={i}><Icon type={i} /><span>{PUZZLES[i].name}</span>{s === null ? <em>{none}</em> : <><i><u style={{ width: `${s / top * 100}%` }} /></i><b>{s.toFixed(1)}s</b></>}</li>)}</ul>;
}

/* ---------- dashboard ---------- */
export function Home({ m }: M) {
  return <>
    <section id="panel" data-view="home" aria-label="Play">
      <h2>Own the most land in 3 minutes</h2>
      <div className="quick"><button className="go" type="button" onClick={() => { location.hash = 'quick'; }}>Quick play</button><p className="soft">Match with whoever is online now</p></div>
      {m.fresh && <a className="alt split learn" href="#tutorial"><span>New here?</span><small>Take the 1-minute tutorial</small></a>}
      <DailyButton m={m} />
      <Levels m={m} />
      <div className="row pair"><button className="alt" type="button" onClick={() => m.start()}>Play computers</button><button className="alt" type="button" onClick={() => { location.hash = newCode(); }}>Play with friends</button></div>
      <Join />
    </section>
    <section id="dash" aria-label="Your results">{m.past.length ? <Results m={m} /> : <Welcome />}</section>
  </>;
}

function Join() {
  const [wrong, setWrong] = useState(false);
  const go = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code')).trim().toLowerCase().split('#').at(-1)!;   // a code, or the whole link
    if (ROOM_CODE.test(code)) location.hash = code; else setWrong(true);
  };
  return <form className="join" onSubmit={go}>
    <label htmlFor="code">Got a code from a friend?</label>
    <div className="row"><input id="code" name="code" placeholder="ABC234" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-invalid={wrong} aria-describedby={wrong ? 'code-help' : undefined} onChange={() => setWrong(false)} /><button className="alt" type="submit">Join</button></div>
    {wrong && <p id="code-help" role="alert">A code has 6 letters and numbers, like ABC234.</p>}
  </form>;
}

function Results({ m }: M) {
  const s = summary(m.past), day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return <>
    <Tiles of={[['Matches', s.matches], ['Wins', s.wins, `${Math.round(s.wins / s.matches * 100)}%`], ['Best score', s.best || '–'], ['Duels won', s.won, `of ${s.won + s.lost}`]]} />
    <div className="card"><h3>Puzzle speed<small>Your average time</small></h3><Speeds of={s.speeds} none="Not solved yet" /></div>
    <div className="card recent"><h3>Recent matches</h3><ul className="past">{m.past.slice(0, 5).map(p => <li key={p.at}>
      <b className={p.place === 1 ? 'first' : ''}>{PLACES[p.place - 1]}</b><span>{points(p.score)}<small>{p.daily ? 'Daily board' : p.quick ? 'Quick play' : p.friends ? 'With friends' : `${title(p.level)} level`}</small></span><time dateTime={new Date(p.at).toISOString()}>{day.format(p.at)}</time></li>)}</ul></div>
  </>;
}

const Welcome = () => <div className="card wide"><h3>New here?</h3>
  <ol className="steps">
    <li><b>Pick</b>Choose a hex touching your land.</li>
    <li><b>Solve</b>Finish its quick picture puzzle to own it.</li>
    <li><b>Defend</b>Win the duel when a rival attacks it.</li>
  </ol>
  <p className="soft">Your wins, best score and puzzle speeds show up here after your first match. <a href="#tutorial">Learn by playing</a> or <a href="#how">see the full rules</a>.</p>
</div>;

/* ---------- the daily board ---------- */
const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
function DailyButton({ m }: M) {
  const day = today(), t = m.try?.day === day ? m.try : null, run = streak(m.try, day);
  return <button className="alt split" type="button" onClick={() => { location.hash = 'daily'; }}><span>Daily board</span><small>{t ? `${t.score === null ? 'Played' : points(t.score)}. Next in ${untilNext()}` : run ? `Keep your streak: ${days(run)}` : 'New today'}</small></button>;
}

export function Daily({ m }: M) {
  const day = today(), t = m.try?.day === day ? m.try : null, played = t?.score != null;
  return <section id="panel" data-view="daily" aria-label="Daily board">
    <h2>Daily board {day}</h2>
    <p className="soft">{played ? 'You have played today. You can go again for fun, but the first try is the one that counts.' : t ? 'You left today\'s match before the end, so it has no score. You can still play for fun.' : 'Everyone gets the same board today, with the same puzzles. Only your first try counts.'}</p>
    {played && <div className="card"><h3>{PLACES[t.place - 1]} with {points(t.score!)}</h3><Today m={m} /></div>}
    <button className={t ? 'alt' : 'go'} type="button" onClick={() => m.join('daily')}>{t ? 'Play for fun' : 'Play today\'s board'}</button>
    <Tiles of={[['Streak', days(streak(m.try, day))], ['Next board in', untilNext()]]} />
  </section>;
}

/** Today's score against everyone's, and the text to share. */
export function Today({ m }: M) {
  const text = share(m.try!), box = useRef<HTMLPreElement>(null), [copied, setCopied] = useState(false);
  const send = async () => {
    if (matchMedia('(pointer:coarse)').matches && navigator.share) return void navigator.share({ text }).catch(() => { /* they changed their mind */ });   // phones have a proper share sheet
    let ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
    if (!ok) { getSelection()!.selectAllChildren(box.current!); ok = document.execCommand('copy'); }   // the old way still works where the new one is blocked
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };
  return <div className="today">
    <p role="status">{m.standing ? compared(m.standing) : ' '}</p>
    <pre ref={box} aria-label="What you will share">{text}</pre>
    <button className="go" type="button" onClick={send}>{copied ? 'Copied' : 'Share result'}</button>
  </div>;
}

/* ---------- how to play ---------- */
export const Swatch = ({ look }: { look: string }) => <svg className={`swatch ${look}`} viewBox="-22 -22 44 48" aria-hidden="true"><path className="side" d={look === 'tall' ? 'M-17-3 0 7 17-3V15L0 25-17 15Z' : 'M-17-3 0 7 17-3V9L0 19-17 9Z'} /><path className="top" d="M0-19 17-10V5L0 14-17 5V-10Z" />
  {look === 'cracked' && <path className="mark" d="M4-16 9-8 3-2 10 4 5 11" />}{look === 'shielded' && <path className="ring" d="M0-14 12.5-7V2.5L0 9.5-12.5 2.5V-7Z" />}{look === 'gem' && <path fill="#fff" d="M0-14 7-5 0 4-7-5Z" />}</svg>;

export const How = () => <section id="panel" data-view="how" aria-label="How to play">
  <h2>How to play</h2>
  <p className="soft">Four players, 3 minutes, 37 hexes. Whoever holds the most land at the end wins. When you play with friends, the host can change the number of players, the size, the time, the puzzles and the computer players.</p>
  <div className="card"><h3>Learn by playing</h3><p className="soft">Four short steps on a small board. It takes about a minute, and you can leave at any time.</p><a className="go" href="#tutorial">Start the tutorial</a></div>
  <div className="card"><h3>In a match</h3><ol className="steps">
    <li><b>Take land</b>Pick a hex with a white edge and solve its puzzle within {RULES.claim} seconds.</li>
    <li><b>Race</b>Two players on one hex get the same puzzle, and the first to solve it wins. Finish within {RULES.late} seconds of losing and your next steal gets {RULES.bonus} extra seconds.</li>
    <li><b>Steal</b>Solve the puzzle on a rival's hex to take it. The number on it is how many seconds you'd have.</li>
    <li><b>Defend</b>When someone goes for your hex, press Defend within {RULES.call} seconds. You both get the puzzle, and the winner keeps the hex.</li>
    <li><b>Stay joined up</b>Land cut off from your star scores nothing until you join it up again.</li>
    <li><b>Don't guess</b>A wrong answer freezes you for {RULES.freeze} seconds.</li>
  </ol></div>
  <div className="card"><h3>Reading the board</h3><ul className="legend">
    <li><Swatch look="tall" /><span><b>Tall</b>Just taken and harder to steal. It sinks over time.</span></li>
    <li><Swatch look="shielded" /><span><b>Dashed edge</b>Shielded. Nobody can take it for {RULES.shield} seconds.</span></li>
    <li><Swatch look="cracked" /><span><b>Cracked</b>A weak link. Lose it and more land gets cut off.</span></li>
    <li><Swatch look="dark" /><span><b>Dark</b>Cut off from its star. Scores nothing.</span></li>
    <li><Swatch look="gem" /><span><b>Diamond</b>The middle hex, worth {RULES.diamond} points.</span></li>
  </ul></div>
  <div className="card"><h3>The seven puzzles</h3><ul className="legend">{PUZZLES.map((z, i) => <li key={i}><Icon type={i} /><span><b>{z.name}</b>{z.how}</span></li>)}</ul><a className="alt" href="#practice">Practise them</a></div>
  <div className="card"><h3>Keys</h3><dl className="keys"><dt><kbd>Tab</kbd></dt><dd>Move between hexes</dd><dt><kbd>Enter</kbd></dt><dd>Pick a hex</dd><dt><kbd>D</kbd></dt><dd>Defend</dd><dt><kbd>Esc</kbd></dt><dd>Leave a puzzle</dd></dl></div>
</section>;

/* ---------- settings ---------- */
const Switch = ({ name, note, on, set }: { name: string; note: string; on: boolean; set: (on: boolean) => void }) => <label className="switch"><span><b>{name}</b>{note}</span><input type="checkbox" role="switch" checked={on} onChange={e => set(e.target.checked)} /></label>;

export function Settings({ m }: M) {
  const [sure, setSure] = useState(false), { length } = m.past;
  return <section id="panel" data-view="settings" aria-label="Settings">
    <h2>Settings</h2>
    <div className="card"><NameField m={m} /></div>
    <div className="card"><Switch name="Sound" note="Beeps for wins, losses and attacks." on={soundOn()} set={() => m.sound()} /><Switch name="3D board" note="Turn this off if the game feels slow or your phone gets warm." on={m.solid} set={on => m.setSolid(on)} /><Switch name="Creatures" note="The little ones wandering around the menus." on={m.creatures} set={on => m.setCreatures(on)} /></div>
    <div className="card"><Levels m={m} /><p className="soft">Used for matches on your own.</p></div>
    <div className="card"><h3>Your results</h3><p className="soft">{length ? `${length} ${length === 1 ? 'match is' : 'matches are'} saved in this browser. Nobody else can see them. Deleting them also ends your daily streak.` : 'Nothing saved yet. Results stay in this browser.'}</p>
      {length > 0 && (sure ? <div className="row"><button className="alt danger" type="button" onClick={() => { m.clear(); setSure(false); }}>Delete them for good</button><button className="alt" type="button" autoFocus onClick={() => setSure(false)}>Keep them</button></div>
        : <button className="alt" type="button" onClick={() => setSure(true)}>Delete my results</button>)}</div>
  </section>;
}
