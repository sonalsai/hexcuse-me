import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { LEVELS, NAMES, PUZZLES, RULES, rngFrom } from '../shared/rules.ts';
import { createBoard } from './board.ts';
import { Icon } from './icons.tsx';
import type { Match } from './match.ts';
import { newCode } from './online.ts';
import { Puzzle } from './Puzzle.tsx';
import { beep, soundOn } from './sound.ts';

type M = { m: Match };
const home = (m: Match) => { if (m.online) location.hash = ''; else m.menu(); };   // main.tsx follows the address in and out of rooms
const useFrame = (m: Match, draw: () => void) => useLayoutEffect(() => { draw(); return m.onFrame(draw); });   // no dependency list: each render brings a fresh draw()

export function App({ m }: M) {
  useSyncExternalStore(m.subscribe, () => m.view);
  return <>
    <Header m={m} />
    <Scores m={m} />
    <main id="stage"><Board m={m} /><Defend m={m} /></main>
    <Panel m={m} />
    <p className="sr" role="status">{m.said}</p>
  </>;
}

function Header({ m }: M) {
  const playing = m.mode === 'play', timed = playing || m.mode === 'end';
  return <header>
    <h1>Hexcuse Me</h1>
    <span id="clock" role="timer" aria-label="Time left" className={playing && m.seconds <= 10 ? 'end' : ''} style={{ visibility: timed ? undefined : 'hidden' }}>{Math.floor(m.seconds / 60)}:{String(m.seconds % 60).padStart(2, '0')}</span>
    <button className="tool" type="button" aria-label="Sound" aria-pressed={soundOn()} onClick={() => m.sound()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z" /><path d={soundOn() ? 'M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11' : 'M17 9l5 6M22 9l-5 6'} /></svg>
    </button>
    {playing && <button className="tool" type="button" aria-label={m.online ? 'Leave match' : 'Pause'} onClick={() => m.setPause(!m.paused)}>{m.online
      ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      : <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>}</button>}
  </header>;
}

function Scores({ m }: M) {
  const { players } = m.game;
  return <section id="scores" aria-label="Scores">
    <ol>{players.map(p => <li key={p.i} className={`p${p.i}`}><span>{m.who(p.i)}</span><b>{p.score}</b></li>)}</ol>
    <div id="share" aria-hidden="true">{players.map(p => <i key={p.i} className={`p${p.i}`} style={{ flexGrow: p.score }} />)}</div>
  </section>;
}

function Board({ m }: M) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => { const board = createBoard(svg.current!); m.ripple = board.ripple; return m.onFrame(dt => board.draw(m, dt)); }, [m]);
  const press = (e: SyntheticEvent) => { const key = (e.target as Element).closest<SVGElement>('.tile')?.dataset.k; if (key) m.act(key); };
  const type = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e); } };
  return <svg id="board" ref={svg} viewBox="-262 -200 524 392" role="group" aria-label="Board of 37 hexes" style={{ '--me': `var(--p${m.seat})` } as CSSProperties} onClick={press} onKeyDown={type} />;
}

function Defend({ m }: M) {
  const bar = useRef<HTMLElement>(null), c = m.call;
  useFrame(m, () => { if (c && bar.current) bar.current.style.transform = `scaleX(${Math.max(0, (c.callEnd - m.game.t) / RULES.call)})`; });
  return c && <button id="defend" type="button" onClick={() => m.defend()}>Defend from {m.who([...c.who.keys()][0])}<i ref={bar} /></button>;
}

/* ---------- the panel ---------- */
const View = ({ name, children }: { name: string; children: ReactNode }) => <section id="panel" aria-label="Controls" data-view={name}>{children}</section>;

function Panel({ m }: M) {
  if (m.online && m.online.link !== 'on') return <Trouble m={m} />;
  if (m.mode === 'menu') return <Menu m={m} />;
  if (m.mode === 'lobby') return <Lobby m={m} />;
  if (m.mode === 'practice') return <Practice key={m.kind} m={m} />;
  if (m.mode === 'end') return <Result m={m} />;
  if (m.paused && m.online) return <View name="pause"><h2>Leave this match?</h2><p className="soft">It carries on without you, and a computer takes your place.</p><div className="row">
    <button className="go" type="button" onClick={() => m.setPause(false)}>Keep playing</button><button className="alt" type="button" onClick={() => home(m)}>Leave</button>
  </div></View>;
  if (m.paused) return <View name="pause"><h2>Paused</h2><div className="row">
    <button className="go" type="button" onClick={() => m.setPause(false)}>Resume</button><button className="alt" type="button" onClick={() => m.menu()}>Quit to menu</button>
  </div></View>;
  const on = m.me.in ?? m.me.late;
  return on ? <Contest key={`${on.id} ${m.waiting}`} m={m} /> : <Idle m={m} />;
}

function Menu({ m }: M) {
  return <View name="menu">
    <h2>Own the most land in 3 minutes</h2>
    <ul className="rules">
      <li>Pick a hex touching your land and solve its puzzle to own it.</li>
      <li>Two players on one hex get the same puzzle. First to solve it wins.</li>
      <li>Taller hexes are harder to steal. They sink over time.</li>
      <li>Land cut off from your star goes dark and scores nothing. Cracked hexes are the weak links.</li>
    </ul>
    <Levels m={m} />
    <div className="row"><button className="go" type="button" onClick={() => m.start()}>Start match</button><button className="alt" type="button" onClick={() => m.practice(0)}>Practise puzzles</button></div>
    <button className="alt" type="button" onClick={() => { location.hash = newCode(); }}>Play with friends</button>
  </View>;
}

const Levels = ({ m }: M) => <fieldset className="seg"><legend>Computer players</legend><div className="row">{LEVELS.map(l =>
  <label key={l}><input type="radio" name="level" value={l} checked={l === m.level} onChange={() => m.setLevel(l)} /><span>{l[0].toUpperCase() + l.slice(1)}</span></label>)}</div></fieldset>;

function Lobby({ m }: M) {
  const { seats, host } = m.online!, mine = host === m.seat, link = useRef<HTMLInputElement>(null), [copied, setCopied] = useState(false);
  const copy = async () => {
    link.current!.select();
    const ok = await navigator.clipboard?.writeText(location.href).then(() => true, () => false) || document.execCommand('copy');   // the old way still works where the new one is blocked
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };
  return <View name="lobby">
    <h2>Play with friends</h2>
    <p className="soft">Send this link. Whoever opens it joins your match.</p>
    <div className="row link"><input ref={link} readOnly value={location.href} aria-label="Link to this match" onFocus={e => e.target.select()} /><button className="alt" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button></div>
    <ul className="seats">{seats.map((here, i) => <li key={i} className={`p${i}`}>{NAMES[i]}<span>{i === m.seat ? 'You' : here ? 'Friend' : 'Computer'}</span></li>)}</ul>
    {mine && seats.includes(false) && <Levels m={m} />}
    {!mine && <p role="status">Waiting for {NAMES[host]} to start.</p>}
    <div className="row">{mine && <button className="go" type="button" onClick={() => m.start()}>Start match</button>}<button className="alt" type="button" onClick={() => home(m)}>Menu</button></div>
  </View>;
}

function Trouble({ m }: M) {                   // in a room, but not connected to it
  const { link, code } = m.online!, waiting = link === 'joining' || link === 'lost';
  const [title, text] = {
    joining: ['Joining the match', ''],
    lost: ['Connection lost', m.mode === 'play' ? 'Trying again. A computer is playing for you until you are back.' : 'Trying again.'],
    full: ['This match is full', 'Four people are already playing.'],
    moved: ['Open in another tab', 'You are playing this match in another tab.'],
    asleep: ['This room closed', 'Nothing happened in it for 10 minutes.'],
  }[link as Exclude<typeof link, 'on'>];
  return <View name="pause"><h2 role="status">{title}</h2>{text && <p className="soft">{text}</p>}<div className="row">
    {!waiting && <button className="go" type="button" onClick={() => m.join(code)}>{link === 'moved' ? 'Play here' : 'Try again'}</button>}<button className="alt" type="button" onClick={() => home(m)}>Menu</button>
  </div></View>;
}

function Idle({ m }: M) {
  return <View name="idle">
    <h2>{m.last}</h2>
    <ul className="key">{PUZZLES.map((z, i) => <li key={i}><Icon type={i} /><span><b>{z.name}.</b> <span className="soft">{z.how}</span></span></li>)}</ul>
  </View>;
}

function Contest({ m }: M) {                   // the puzzle I'm on, or the one I just lost and may still finish
  const { in: c, late } = m.me, on = (c ?? late)!, z = PUZZLES[on.type], names = m.rivals.map(r => m.who(r.i)).join(' and ');
  const line = !c ? `${m.who(late!.by)} got it. Finish anyway for a bonus.` : c.duel ? `Duel with ${names}` : c.owner !== null ? `Steal from ${m.who(c.owner)}` : names ? `Race with ${names}` : z.how;
  const time = useRef<HTMLDivElement>(null);
  useFrame(m, () => { const { left } = m; time.current!.classList.toggle('low', left < 0.3 || !m.me.in); (time.current!.firstChild as HTMLElement).style.transform = `scaleX(${left})`; });
  return <View name="puzzle">
    <div className="head"><Icon type={on.type} /><div><b>{z.name}</b><span className="soft">{line}</span></div>{c && <button className="alt" type="button" onClick={() => m.leave()}>Leave</button>}</div>
    <div className="time" ref={time}><i /></div>
    <ul className="rivals">{m.rivals.map(r => <li key={r.i} className={`p${r.i}`}>{m.who(r.i)}<span><i style={{ width: `${r.done * 20}%` }} /></span></li>)}</ul>
    {m.waiting ? <p className="wait">{c!.duel ? 'Get ready' : `${m.who(c!.owner!)} can still defend`}</p>
      : <Puzzle type={on.type} puzzle={on.puzzle} submit={a => m.submit(on.id, a)} inert={m.frozen} pop />}
  </View>;
}

function Practice({ m }: M) {
  const { kind } = m, z = PUZZLES[kind], [rng] = useState(() => rngFrom(Date.now()));
  const fresh = (n: number) => ({ n, puzzle: z.gen(rng), at: performance.now() });
  const [round, setRound] = useState(() => fresh(0)), [log, setLog] = useState<number[]>([]), [frozen, setFrozen] = useState(false), done = useRef(-1);
  return <View name="practice">
    <div className="head"><div><b>{z.name}</b><span className="soft">{z.how}</span></div><button className="alt" type="button" onClick={() => m.menu()}>Back</button></div>
    <div className="row">{PUZZLES.map((o, i) => <button key={i} className="alt" type="button" aria-label={o.name} aria-current={i === kind || undefined} onClick={() => m.practice(i)}
      style={{ display: 'grid', placeItems: 'center', padding: 4, ...i === kind && { background: 'var(--ink)', color: 'var(--plate)' } }}><Icon type={i} /></button>)}</div>
    <div><Puzzle key={round.n} type={kind} puzzle={round.puzzle} inert={frozen} submit={a => {
      if (frozen || done.current === round.n) return 'wait';
      const v = z.judge(round.puzzle, a);
      if (v === 'no') { beep(160); setFrozen(true); setTimeout(() => setFrozen(false), RULES.freeze * 1000); }
      if (v === 'ok') { done.current = round.n; beep(520, 780); setLog([...log, (performance.now() - round.at) / 1000]); setTimeout(() => setRound(fresh(round.n + 1)), 650); }
      return v;
    }} /></div>
    <p className="soft">{log.length ? `${log.at(-1)!.toFixed(1)}s. Average ${(log.reduce((s, x) => s + x, 0) / log.length).toFixed(1)}s over ${log.length}.` : 'The target is about 5 seconds.'}</p>
  </View>;
}

function Result({ m }: M) {
  const { rank, title } = m.result(), { took, duels } = m.me, { online: o } = m, wait = !!o && o.host !== m.seat;
  return <View name="end">
    <h2>{title}</h2>
    <ul className="bars">{rank.map(p => <li key={p.i} className={`p${p.i}`}>{m.who(p.i)}<span><i style={{ width: `${p.score / rank[0].score * 100}%` }} /></span><b>{p.score}</b></li>)}</ul>
    <p className="soft">You took {took} hexes. Duels: {duels[0]} won, {duels[1]} lost.</p>
    {wait && <p role="status">Waiting for {NAMES[o.host]} to start another.</p>}
    <div className="row">{!wait && <button className="go" type="button" onClick={() => m.start()}>Play again</button>}<button className="alt" type="button" onClick={() => home(m)}>Menu</button></div>
    <ul className="key">{m.times.map((t, i) => t.length > 0 && <li key={i}><Icon type={i} /><span>{PUZZLES[i].name}: {(t.reduce((s, x) => s + x, 0) / t.length).toFixed(1)}s average, {t.length} solved</span></li>)}</ul>
  </View>;
}
