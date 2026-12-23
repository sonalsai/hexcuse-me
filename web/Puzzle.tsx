// The puzzles on screen. Each reports what was tapped through submit() and shows the verdict.
import { useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react';
import { blocker, flow, type Answer, type Arrow, type Echo, type Fly, type Odd, type Order, type Pipe, type Sum, type Verdict, type Wings } from '../shared/rules.ts';
import { beep } from './sound.ts';

type Submit = (a: Answer) => Verdict | 'wait';   // 'wait': not listening right now
interface Props<P> { p: P; submit: Submit }

const SHAPES = ['M8 20V4h9M8 11h6', 'M8 4h8v10a5 5 0 0 1-9 2', 'M6 5v9h12M13 9v11', 'M6 5h11L7 19h11', 'M8 20V4h5a4.5 4.5 0 0 1 0 9H8'];
const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8], [0, 2, 3, 4, 5, 6, 8], [0, 1, 2, 3, 5, 6, 7, 8], [0, 1, 2, 3, 4, 5, 6, 7, 8]];
const Pips = ({ n, at = PIPS[n - 1] }: { n: number; at?: number[] }) => <svg viewBox="0 0 24 24" aria-hidden="true">{at.map(i => <circle key={i} cx={4.5 + i % 3 * 7.5} cy={4.5 + Math.floor(i / 3) * 7.5} r="2.7" />)}</svg>;

function useFlash() {                          // lights a button up for a moment
  const [lit, setLit] = useState<Record<number, string>>({});
  const flash = (i: number, look: 'on' | 'bad' | 'block', ms: number) => { setLit(l => ({ ...l, [i]: look })); setTimeout(() => setLit(l => ({ ...l, [i]: '' })), ms); };
  return [lit, flash] as const;
}

function OddHex({ p, submit }: Props<Odd>) {
  const [tried, setTried] = useState<Record<number, string>>({});
  const tap = (i: number) => { const v = submit(i); if (v !== 'wait') setTried({ ...tried, [i]: v === 'ok' ? 'on' : 'bad' }); };
  return p.tilt.map((deg, i) => <button key={i} type="button" aria-label={`Shape ${i + 1}`} className={tried[i]} disabled={tried[i] === 'bad'} onClick={() => tap(i)}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path transform={`rotate(${deg} 12 12)` + (i === p.odd ? ' translate(24 0) scale(-1 1)' : '')} d={SHAPES[p.shape]} /></svg>
  </button>);
}

function usePicks(submit: Submit) {            // pick a few in any order. A second tap takes one back, and a wrong set clears them all
  const [got, setGot] = useState<number[]>([]), [lit, flash] = useFlash();
  const tap = (i: number) => {
    const next = got.includes(i) ? got.filter(j => j !== i) : [...got, i], v = submit(next);
    if (v === 'no') { next.forEach(j => flash(j, 'bad', 600)); setGot([]); } else if (v !== 'wait') setGot(next);
  };
  return (i: number) => ({ type: 'button' as const, 'aria-pressed': got.includes(i), className: got.includes(i) ? 'on' : lit[i], onClick: () => tap(i) });
}

function ExactSum({ p, submit }: Props<Sum>) {
  const pick = usePicks(submit);
  return <><p><span className="sr">Make </span>{p.sum}</p>
    {p.dice.map((n, i) => <button key={i} aria-label={`Die ${n}`} {...pick(i)}><Pips n={n} /></button>)}</>;
}

function TapInOrder({ p, submit }: Props<Order>) {
  const [got, setGot] = useState<number[]>([]), [lit, flash] = useFlash();
  const tap = (i: number) => { const v = submit([...got, i]); if (v === 'no') flash(i, 'bad', 600); else if (v !== 'wait') setGot([...got, i]); };
  return p.dots.map((n, i) => <button key={i} type="button" aria-label={`${n} dots`} className={got.includes(i) ? 'on' : lit[i]} disabled={got.includes(i)} onClick={() => tap(i)}><Pips n={n} at={p.spots?.[i]} /></button>);
}

function EchoPads({ p, submit }: Props<Echo>) {
  const [got, setGot] = useState<number[]>([]), [lit, flash] = useFlash();
  const showing = useRef(true), timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const show = (wait: number) => {
    showing.current = true;
    const at = (ms: number, f: () => void) => { timers.current.push(setTimeout(f, wait + ms)); };
    p.seq.forEach((n, i) => at(250 + i * 460, () => flash(n, 'on', 330)));
    at(150 + p.seq.length * 460, () => { showing.current = false; });
  };
  useEffect(() => { show(0); return () => timers.current.forEach(clearTimeout); }, []);
  const tap = (i: number) => {
    if (showing.current) return;
    const v = submit([...got, i]);
    if (v === 'no') { flash(i, 'bad', 500); setGot([]); show(500); }
    if (v === 'part' || v === 'ok') { setGot([...got, i]); flash(i, 'on', 200); beep(300 + i * 70); }
  };
  return [0, 1, 2, 3, 4, 5].map(i => <button key={i} type="button" aria-label={`Pad ${i + 1}`} className={lit[i]} onClick={() => tap(i)}>
    <svg viewBox="0 0 100 92" aria-hidden="true"><path d="M27 5H73L96 46 73 87H27L4 46Z" /></svg>
  </button>);
}

function PipeTurn({ p, submit }: Props<Pipe>) {
  const [turns, setTurns] = useState(() => p.cells.map(c => c.turn));   // keeps counting past 4, so a pipe never spins backwards
  const { lit } = flow(p, turns.map(t => t % 4)), at = (r: number, c: number) => ({ gridArea: `${r + 1}/${c + 2}` });
  const tap = (i: number) => { const next = turns.with(i, turns[i] + 1); if (submit(next.map(t => t % 4)) !== 'wait') setTurns(next); };
  return <>
    {[0, 1, 2].flatMap(r => [0, 1, 2].map(c => !p.cells.some(k => k.y === r && k.x === c) && <s key={`${r}${c}`} style={at(r, c)} />))}
    <u style={at(p.from, -1)} /><u style={at(p.to, 3)} />
    {p.cells.map((k, i) => <button key={i} type="button" aria-label={`Pipe ${i + 1}`} className={lit.includes(i) ? 'lit' : ''} style={at(k.y, k.x)} onClick={() => tap(i)}>
      <svg viewBox="0 0 40 40" aria-hidden="true" style={{ rotate: `${turns[i] * 90}deg` }}><path d={k.bend ? 'M20 0V12A8 8 0 0 0 28 20H40' : 'M20 0V40'} /></svg>
    </button>)}
  </>;
}

function FlyAway({ p, submit }: Props<Fly>) {
  const [got, setGot] = useState<number[]>([]), [lit, flash] = useFlash();
  const tap = (a: Arrow) => {
    const v = submit([...got, a.at]), wall = blocker(p.arrows.filter(x => !got.includes(x.at)), a);
    if (v === 'no') { flash(a.at, 'bad', 1200); if (wall) flash(wall.at, 'block', 1200); } else if (v !== 'wait') setGot([...got, a.at]);   // shows what was in the way
  };
  return Array.from({ length: 12 }, (_, at) => {
    const a = p.arrows.find(x => x.at === at), gone = got.includes(at);
    return a ? <button key={at} type="button" aria-label={`Row ${(at >> 2) + 1}, column ${at % 4 + 1}, points ${['up', 'right', 'down', 'left'][a.way]}`} className={gone ? 'gone' : lit[at]} disabled={gone} style={{ '--x': [0, 1, 0, -1][a.way], '--y': [-1, 0, 1, 0][a.way] } as CSSProperties} onClick={() => tap(a)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path transform={`rotate(${a.way * 90} 12 12)`} d="M12 20.5V4.5M5 11.5l7-7 7 7" /></svg>
    </button> : <s key={at} />;
  });
}

function Butterfly({ p, submit }: Props<Wings>) {
  const pick = usePicks(submit), all = [p.given, ...p.spots], row = (i: number) => Math.floor(i / 3) + 1, where = (i: number) => `row ${row(i)}, ${i % 3 + 1} from the body`;
  const spot = <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><circle cx="12" cy="12" r="5" /></svg>;
  const wing = (col: number) => <svg className="wing" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ gridArea: `1/${col}/${p.rows + 1}/${col + 3}` }}><path d="M100 9C78-4 22-7 6 6-5 16-2 40 7 50-2 60-3 82 6 93 20 106 76 103 100 90Z" /></svg>;
  return <>
    <p className="sr">Spots on the left wing: {all.toSorted((a, b) => a - b).map(where).join('; ')}</p>
    {wing(1)}{wing(5)}<u style={{ gridArea: `1/4/${p.rows + 1}` }} />
    {Array.from({ length: p.rows * 3 }, (_, i) => <i key={i} className={all.includes(i) ? 'on' : ''} style={{ gridArea: `${row(i)}/${3 - i % 3}` }}>{spot}</i>)}
    {Array.from({ length: p.rows * 3 }, (_, i) => { const at = { gridArea: `${row(i)}/${5 + i % 3}` }; return i === p.given ? <i key={i} className="on" style={at}>{spot}</i> : <button key={i} aria-label={`Right wing, ${where(i)}`} style={at} {...pick(i)}>{spot}</button>; })}
  </>;
}

const SCREENS: [string, ComponentType<Props<any>>][] = [['odd', OddHex], ['sum', ExactSum], ['order', TapInOrder], ['echo', EchoPads], ['pipe', PipeTurn], ['fly', FlyAway], ['wings', Butterfly]];   // in the order of PUZZLES

/** Give it a new `key` for each new puzzle. */
export function Puzzle({ type, puzzle, submit, inert, pop }: { type: number; puzzle: unknown; submit: Submit; inert: boolean; pop?: boolean }) {
  const [look, Screen] = SCREENS[type];
  return <div className={`puz ${look}` + (pop ? ' pop' : '')} inert={inert}><Screen p={puzzle} submit={submit} /></div>;
}
