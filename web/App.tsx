import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react';
import { NAMES, PUZZLES, RULES, rngFrom } from '../shared/rules.ts';
import { createBoard, type Board as BoardKind } from './board.ts';
import { Icon } from './icons.tsx';
import type { Match } from './match.ts';
import { Daily, Home, How, NameField, RoomSettings, Settings, Speeds, Swatch, Tabs, Tiles, Today } from './Pages.tsx';
import { Puzzle } from './Puzzle.tsx';
import { beep, soundOn } from './sound.ts';
import { LESSONS } from './tutorial.ts';

type M = { m: Match };
const home = (m: Match) => { if (location.hash.length > 1) location.hash = ''; else m.menu(); };   // main.tsx follows the address between screens and rooms
const useFrame = (m: Match, draw: () => void) => useLayoutEffect(() => { draw(); return m.onFrame(draw); });   // no dependency list: each render brings a fresh draw()

export function App({ m }: M) {
  useSyncExternalStore(m.subscribe, () => m.view);
  const game = m.mode === 'lobby' || m.mode === 'play' || m.mode === 'end', scored = m.mode === 'play' || m.mode === 'end';
  return <div id="app" className={game ? 'game' : 'page ' + m.page}>
    <Header m={m} />
    <main>
      {scored && <Scores m={m} />}
      <div id="stage" aria-hidden={!scored}><Board m={m} /><Defend m={m} /></div>
      <Panel m={m} />
    </main>
    <p className="sr" role="status">{m.said}</p>
  </div>;
}

function Header({ m }: M) {
  const playing = m.mode === 'play', timed = (playing && !m.guide) || m.mode === 'end';
  return <header>
    <h1>Hexcuse Me</h1>
    {(m.mode === 'menu' || m.mode === 'practice') && m.name && <Tabs page={m.page} />}
    {timed && <span id="clock" role="timer" aria-label="Time left" className={playing && m.seconds <= 10 ? 'end' : ''}>{Math.floor(m.seconds / 60)}:{String(m.seconds % 60).padStart(2, '0')}</span>}
    <button className="tool" type="button" aria-label="Sound" aria-pressed={soundOn()} onClick={() => m.sound()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z" /><path d={soundOn() ? 'M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11' : 'M17 9l5 6M22 9l-5 6'} /></svg>
    </button>
    {playing && <button className="tool" type="button" aria-label={m.guide ? 'Leave tutorial' : m.online ? 'Leave match' : 'Pause'} onClick={() => m.guide ? home(m) : m.setPause(!m.paused)}>{m.online || m.guide
      ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      : <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>}</button>}
  </header>;
}

function Scores({ m }: M) {
  const players = m.game.present;
  return <section id="scores" aria-label="Scores">
    <ol>{players.map(p => <li key={p.i} className={`p${p.i}`}><span>{m.who(p.i)}</span><b>{p.score}</b></li>)}</ol>
    <div id="share" aria-hidden="true">{players.map(p => <i key={p.i} className={`p${p.i}`} style={{ flexGrow: p.score }} />)}</div>
  </section>;
}

function Board({ m }: M) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {                            // the drawn board shows at once, and the 3D one takes over when it's ready
    let board = createBoard(host.current!), gone = false; const use = (b: BoardKind) => { board.destroy(); board = b; m.ripple = b.ripple; };
    m.ripple = board.ripple;
    const back = () => { if (!gone) use(createBoard(host.current!)); };
    if (m.solid) import('./board3d.ts').then(({ createBoard3d }) => { if (!gone) { const b = createBoard3d(host.current!, back); use(b); } }).catch(() => { /* no 3D here: the drawn board stays */ });
    const stop = m.onFrame(dt => board.draw(m, dt));
    return () => { gone = true; stop(); board.destroy(); };
  }, [m, m.solid]);
  const press = (e: SyntheticEvent) => { const key = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k; if (key) m.act(key); };
  const type = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); press(e); } };
  return <div id="board" ref={host} role="group" aria-label={`Board of ${m.game.tiles.size} hexes`} style={{ '--me': `var(--p${m.seat})` } as CSSProperties} onClick={press} onKeyDown={type} />;
}

function Defend({ m }: M) {
  const bar = useRef<HTMLElement>(null), c = m.call;
  useFrame(m, () => { if (c && bar.current) bar.current.style.transform = `scaleX(${Math.max(0, (c.callEnd - m.game.t) / RULES.call)})`; });
  return c && <button id="defend" type="button" onClick={() => m.defend()}>Defend from {m.who([...c.who.keys()][0])}<i ref={bar} /></button>;
}

/* ---------- the panel ---------- */
const View = ({ name, children }: { name: string; children: ReactNode }) => <section id="panel" aria-label="Controls" data-view={name}>{children}</section>;

function Panel({ m }: M) {
  if (!m.name) return <View name="home"><h2>What should we call you?</h2><p className="soft">The people you play with see this name. You can change it later in Settings.</p><NameField m={m} first /></View>;
  if (m.online && m.online.link !== 'on') return <Trouble m={m} />;
  if (m.mode === 'menu') return m.page === 'how' ? <How /> : m.page === 'settings' ? <Settings m={m} /> : m.page === 'daily' ? <Daily m={m} /> : <Home m={m} />;
  if (m.mode === 'lobby') return m.daily ? <View name="lobby"><h2>Setting up the board</h2></View> : m.quick ? <Finding m={m} /> : <Lobby m={m} />;
  if (m.mode === 'practice') return <Practice key={m.kind} m={m} />;
  if (m.mode === 'end') return <Result m={m} />;
  if (m.paused && m.online) return <View name="pause"><h2>Leave this match?</h2><p className="soft">{m.online.daily?.counts ? 'Today\'s score only counts if you finish. The clock keeps running, and a computer plays while you are gone.' : m.covered() ? 'It carries on without you, and a computer takes your place.' : 'It carries on without you. Your land stays, but nobody defends it.'}</p><div className="row">
    <button className="go" type="button" onClick={() => m.setPause(false)}>Keep playing</button><button className="alt" type="button" onClick={() => home(m)}>Leave</button>
  </div></View>;
  if (m.paused) return <View name="pause"><h2>Paused</h2><div className="row">
    <button className="go" type="button" onClick={() => m.setPause(false)}>Resume</button><button className="alt" type="button" onClick={() => m.menu()}>Quit</button>
  </div></View>;
  if (m.away) return <View name="pause"><h2 role="status">Still there?</h2><p className="soft">A computer is playing for you.</p><div className="row"><button className="go" type="button" autoFocus onClick={() => m.back()}>I'm back</button></div></View>;
  const on = m.me.in ?? m.me.late;
  return on ? <Contest key={`${on.id} ${m.waiting}`} m={m} /> : m.guide ? <Lesson m={m} /> : <Idle m={m} />;
}

function Lobby({ m }: M) {
  const { seats, names, host, setup } = m.online!, mine = host === m.seat, { alone } = m, link = useRef<HTMLInputElement>(null), [copied, setCopied] = useState(false);
  const copy = async () => {
    link.current!.select();
    const ok = await navigator.clipboard?.writeText(location.href).then(() => true, () => false) || document.execCommand('copy');   // the old way still works where the new one is blocked
    if (ok) { setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };
  return <View name="lobby">
    <div className="invite"><h2>Play with friends</h2><p className="code"><span className="sr">Code </span>{m.online!.code.toUpperCase()}</p></div>
    <div className="row link"><input ref={link} readOnly value={location.href} aria-label="Link to this match" onFocus={e => e.target.select()} /><button className="alt" type="button" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button></div>
    <p className="soft" role="status">{seats.filter(Boolean).length} of {seats.length} players here</p>
    <ul className="seats">{seats.map((here, i) => <li key={i} className={`p${i}`}>{mine && !here
      ? <label className="switch"><span>Computer</span><input type="checkbox" role="switch" aria-label={`Computer plays ${NAMES[i]}`} checked={setup!.bots[i]} onChange={e => m.setBot(i, e.target.checked)} /></label>
      : <><b>{here ? names[i] : NAMES[i]}</b><span>{i === m.seat ? 'You' : here ? 'Friend' : setup!.bots[i] ? 'Computer' : 'Empty'}</span></>}</li>)}</ul>
    {m.fresh && <p className="soft">New to this? <a href="#tutorial" target="_blank">Take the 1-minute tutorial</a> in another tab.</p>}
    <RoomSettings m={m} mine={mine} />
    {(!mine || alone) && <p role="status">{mine ? 'Turn on a computer, or wait for a friend to join.' : `${names[host] ?? 'The host'} chooses the settings and starts the match.`}</p>}
    <div className="row">{mine && <button className="go" type="button" disabled={alone} onClick={() => m.start()}>Start match</button>}<button className="alt" type="button" onClick={() => home(m)}>Home</button></div>
  </View>;
}

function Finding({ m }: M) {                   // quick play, before the match starts
  const { seats, names } = m.online!, all = seats.every(Boolean), left = m.startsIn;
  return <View name="lobby">
    <h2>{all ? 'Everyone is here' : 'Finding players'}</h2>
    <p className="count" role="timer" aria-label="Seconds until the match starts">{left}</p>
    <p className="soft">{all ? 'The match is about to start.' : 'The match starts when four people are here or the clock runs out. Computers take the empty seats.'}</p>
    <ul className="seats">{seats.map((here, i) => <li key={i} className={`p${i}`}><b>{here ? names[i] : NAMES[i]}</b><span>{i === m.seat ? 'You' : here ? 'Player' : 'Waiting'}</span></li>)}</ul>
    <button className="alt" type="button" onClick={() => home(m)}>Cancel</button>
  </View>;
}

function Trouble({ m }: M) {                   // in a room, but not connected to it
  const { link, code } = m.online!, { quick, auto, daily } = m, waiting = link === 'joining' || link === 'lost';
  const [title, text] = {
    joining: [daily ? 'Setting up the board' : quick ? 'Finding players' : 'Joining the match', ''],
    lost: ['Connection lost', m.mode === 'play' && m.covered() ? 'Trying again. A computer is playing for you until you are back.' : 'Trying again.'],
    full: ['This match is full', 'Every place is taken.'],
    moved: ['Open in another tab', 'You are playing this match in another tab.'],
    asleep: auto ? ['This match is over', 'You were away too long.'] : ['This room closed', 'Nothing happened in it for 10 minutes.'],
    fast: ['You were removed', 'Your answers came in faster than a person can solve them.'],
  }[link as Exclude<typeof link, 'on'>];
  return <View name="pause"><h2 role="status">{title}</h2>{text && <p className="soft">{text}</p>}<div className="row">
    {!waiting && link !== 'fast' && <button className="go" type="button" onClick={() => { if (daily && link === 'asleep') m.show('daily'); else m.join(code); }}>{link === 'moved' ? 'Play here' : daily ? 'Daily board' : quick ? 'Find a new match' : 'Try again'}</button>}<button className="alt" type="button" onClick={() => home(m)}>Home</button>
  </div></View>;
}

function Idle({ m }: M) {
  return <View name="idle">
    <h2>{m.last}</h2>
    <ul className="key">{PUZZLES.map((z, i) => (m.online?.setup?.kinds.includes(i) ?? true) && <li key={i}><Icon type={i} /><span><b>{z.name}.</b> <span className="soft">{z.how}</span></span></li>)}</ul>
  </View>;
}

function Lesson({ m }: M) {                    // the tutorial, between puzzles
  const { step, lesson } = m.guide!;
  if (!lesson) return <View name="learned">
    <h2>Now you know how to play</h2>
    <p className="soft">A real match lasts {RULES.seconds / 60} minutes, and the most land wins. You get less time for each puzzle, and only {RULES.call} seconds to press Defend.</p>
    <ul className="legend">
      <li><Swatch look="dark" /><span><b>Stay joined up</b>Land cut off from your star scores nothing.</span></li>
      <li><Swatch look="shielded" /><span><b>Dashed edge</b>Nobody can take this hex for {RULES.shield} seconds.</span></li>
      <li><Swatch look="gem" /><span><b>Diamond</b>The middle hex is worth {RULES.diamond} points.</span></li>
    </ul>
    <div className="row"><button className="go" type="button" onClick={() => { history.replaceState(null, '', location.pathname); m.menu(); m.start(); }}>Play computers</button><button className="alt" type="button" onClick={() => home(m)}>Home</button></div>
  </View>;
  return <View name="lesson">
    <h2>{m.last}</h2>
    <ol className="steps">{LESSONS.map((l, i) => <li key={i} className={i < step ? 'done' : undefined} aria-current={i === step ? 'step' : undefined}><b>{l.title}</b>{i === step && l.text}</li>)}</ol>
  </View>;
}

function Contest({ m }: M) {                   // the puzzle I'm on, or the one I just lost and may still finish
  const { in: c, late } = m.me, on = (c ?? late)!, z = PUZZLES[on.type], names = m.rivals.map(r => m.who(r.i)).join(' and ');
  const title = !c ? `${m.who(late!.by)} got it` : c.duel ? `Duel with ${names}` : c.owner !== null ? `Steal from ${m.who(c.owner)}` : names ? `Race with ${names}` : z.name;
  const time = useRef<HTMLDivElement>(null);
  useFrame(m, () => { const { left } = m; time.current!.classList.toggle('low', left < 0.3 || !m.me.in); (time.current!.firstChild as HTMLElement).style.transform = `scaleX(${left})`; });
  return <View name="puzzle">
    <div className="head"><Icon type={on.type} /><div><b>{title}</b><span className="soft">{c ? z.how : 'Finish anyway for a bonus'}</span></div>{c && <button className="alt" type="button" onClick={() => m.leave()}>Leave</button>}</div>
    <div className="time" ref={time}><i /></div>
    <ul className="rivals">{m.rivals.map(r => <li key={r.i} className={`p${r.i}`}>{m.who(r.i)}<span><i style={{ width: `${r.done * 20}%` }} /></span></li>)}</ul>
    {m.waiting ? <p className="wait">{c!.duel ? 'Get ready' : `${m.who(c!.owner!)} can still defend`}</p>
      : <Puzzle type={on.type} puzzle={on.puzzle} submit={a => m.submit(on.id, a)} inert={m.frozen} pop />}
    {m.guide?.lesson?.tip && !m.waiting && <p className="tip">{m.frozen ? 'Not quite. Wait a moment, then try again.' : m.guide.lesson.tip}</p>}
  </View>;
}

function Practice({ m }: M) {
  const { kind } = m, z = PUZZLES[kind], [rng] = useState(() => rngFrom(Date.now()));
  const fresh = (n: number) => ({ n, puzzle: z.gen(rng), at: performance.now() });
  const [round, setRound] = useState(() => fresh(0)), [log, setLog] = useState<number[]>([]), [frozen, setFrozen] = useState(false), done = useRef(-1);
  return <View name="practice">
    <h2>Practise</h2>
    <div className="row picks">{PUZZLES.map((o, i) => <button key={i} className="alt" type="button" aria-label={o.name} aria-current={i === kind || undefined} onClick={() => m.practice(i)}><Icon type={i} /><span>{o.name}</span></button>)}</div>
    <div className="card"><p className="ask">{z.how}</p><Puzzle key={round.n} type={kind} puzzle={round.puzzle} inert={frozen} submit={a => {
      if (frozen || done.current === round.n) return 'wait';
      const v = z.judge(round.puzzle, a);
      if (v === 'no') { beep(160); setFrozen(true); setTimeout(() => setFrozen(false), RULES.freeze * 1000); }
      if (v === 'ok') { done.current = round.n; beep(520, 780); setLog([...log, (performance.now() - round.at) / 1000]); setTimeout(() => setRound(fresh(round.n + 1)), 650); }
      return v;
    }} /><p className="soft">{log.length ? `${log.at(-1)!.toFixed(1)}s. Average ${(log.reduce((s, x) => s + x, 0) / log.length).toFixed(1)}s over ${log.length}.` : 'The target is about 5 seconds.'}</p></div>
  </View>;
}

function Result({ m }: M) {
  const { rank, title } = m.result(), { took, duels, score } = m.me, { online: o, record } = m, wait = !!o && !m.auto && o.host !== m.seat;
  return <View name="end">
    <h2>{title}</h2>
    {record && <p className="record">New best score: {score}</p>}
    <ul className="bars">{rank.map(p => <li key={p.i} className={`p${p.i}`}><em>{m.who(p.i)}</em><span><i style={{ width: `${p.score / rank[0].score * 100}%` }} /></span><b>{p.score}</b></li>)}</ul>
    {m.daily && (o!.daily?.counts && m.try?.score != null ? <Today m={m} /> : m.try?.score != null && <p className="soft">That one was for fun. Your score for today is still {m.try.score}.</p>)}
    {wait && <p role="status">Waiting for {o.names[o.host]} to start another.</p>}
    {!wait && m.alone && <p role="status">Everyone else has left. Turn on a computer in the settings, or wait for a friend.</p>}
    <div className="row">{!wait && <button className={m.daily ? 'alt' : 'go'} type="button" disabled={m.alone} onClick={() => m.start()}>{m.daily ? 'Play for fun' : 'Play again'}</button>}{o && !m.auto && !wait && <button className="alt" type="button" onClick={() => m.settle()}>Change settings</button>}<button className="alt" type="button" onClick={() => home(m)}>Home</button></div>
    <Tiles of={[['Hexes taken', took], ['Duels won', duels[0], `of ${duels[0] + duels[1]}`]]} />
    {m.times.some(t => t.length) && <><h3>Your puzzle speed</h3><Speeds of={m.times.map(t => t.length ? t.reduce((s, x) => s + x, 0) / t.length : null)} /></>}
  </View>;
}
