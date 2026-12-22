import { read, save } from './browser.ts';

let audio: AudioContext | undefined, on = read('sound') !== '0';
export const soundOn = () => on;
export const toggleSound = () => { on = !on; save('sound', on ? '1' : '0'); };
export const unlockSound = () => { try { audio ??= new AudioContext(); } catch { /* no sound on this browser */ } };  // browsers want a tap first
export const beep = (...notes: number[]) => {
  if (!on || !audio) return;
  for (const [i, f] of notes.entries()) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.08;
    o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.17);
  }
};
