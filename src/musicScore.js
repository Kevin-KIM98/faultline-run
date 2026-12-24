// 배경 음악의 악보: 곡 설정(조·빠르기·화음 진행)에서 "몇 번째 16분음표에 어떤 음을 내는가"를 계산한다.
// 소리는 내지 않는다 (브라우저 없음 → node 테스트). 연주는 music.js, 곡 설정은 data/audio.json의 music.
import { mulberry32 } from './rng.js';

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
// 분산화음: 화음의 몇 번째 음을 차례로 낼지 (3 = 한 옥타브 위의 밑음)
const ARPS = { up: [0, 1, 2, 3], updown: [0, 1, 2, 3, 2, 1], skip: [0, 2, 1, 3, 2, 3, 1, 2] };
// 가락의 박자 (한 마디 16칸 중 음을 내는 칸)
const RHYTHMS = [
  [0, 4, 6, 8, 12],
  [0, 3, 6, 10, 12],
  [0, 2, 4, 8, 11, 14],
  [0, 6, 8, 14],
];
export const STEPS = 16; // 한 마디 = 16분음표 16칸
export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const TOP = 88; // 이보다 높은 음은 한 옥타브 내린다 (귀에 따갑다)
const fold = (m) => (m > TOP ? m - 12 : m);

// song: { bpm, root, scale, prog, arp, seed }, form: 네 마디 묶음의 차례 (A 기본, B 가락 추가, C 북을 쉬는 대목)
export function createScore(song, form) {
  const scale = SCALES[song.scale];
  const bars = song.prog.length;
  const phrase = bars * STEPS;
  const total = form.length * phrase;
  // 음계의 n번째 음까지의 반음 수 (7 이상이면 옥타브 위)
  const tone = (n) => 12 * Math.floor(n / 7) + scale[((n % 7) + 7) % 7];
  const chord = (bar) => {
    const d = song.prog[bar % bars];
    return [tone(d), tone(d + 2), tone(d + 4), tone(d) + 12];
  };
  const bassOf = (bar) => {
    let m = song.root + tone(song.prog[bar % bars]);
    while (m > song.root + 7) m -= 12;
    return m;
  };
  const arp = ARPS[song.arp];

  // 가락: 다섯 음 음계 위를 한두 칸씩 걷는다. 묶음마다 같은 가락이 되풀이된다
  const penta = song.scale === 'major' ? [0, 1, 2, 4, 5] : [0, 2, 3, 4, 6];
  const pentaTone = (p) => 12 * Math.floor(p / 5) + scale[penta[p % 5]];
  const lead = new Map();
  {
    const rnd = mulberry32(song.seed);
    let p = 3;
    for (let bar = 0; bar < bars; bar++) {
      const rhythm = RHYTHMS[Math.floor(rnd() * RHYTHMS.length)];
      const tones = chord(bar).map((t) => ((t % 12) + 12) % 12);
      rhythm.forEach((s, k) => {
        p = Math.max(0, Math.min(8, p + [-2, -1, -1, 0, 1, 1, 2][Math.floor(rnd() * 7)]));
        // 마디의 첫 음은 그 마디의 화음에 든 음으로 맞춘다
        if (k === 0) for (const q of [p, p + 1, p - 1, p + 2, p - 2]) if (q >= 0 && q <= 8 && tones.includes(pentaTone(q) % 12)) {
          p = q;
          break;
        }
        const until = (rhythm[k + 1] ?? STEPS) - s;
        lead.set(bar * STEPS + s, { midi: fold(song.root + 24 + pentaTone(p)), dur: Math.min(until, 4) * 0.9 });
      });
    }
  }

  return {
    total,
    bars,
    // step: 처음부터 센 16분음표 번호, scene: race(주행) / calm(시작·결과 화면) / fail(실패)
    stepEvents(step, scene = 'race') {
      const pos = ((step % total) + total) % total;
      const section = form[Math.floor(pos / phrase)];
      const bar = Math.floor(pos / STEPS) % bars;
      const s = pos % STEPS;
      const lastBar = bar === bars - 1;
      const ch = chord(bar);
      const out = [];
      if (s === 0) for (const t of ch.slice(0, 3)) out.push({ inst: 'pad', midi: song.root + 12 + t, dur: STEPS, vel: scene === 'race' ? 1 : 1.5 });
      if (scene === 'fail') return out;
      const note = ch[arp[(bar * STEPS + s) % arp.length]];
      if (scene === 'calm') {
        if (s % 2 === 0) out.push({ inst: 'arp', midi: fold(song.root + 24 + note), dur: 1.5, vel: s % 8 === 0 ? 0.9 : 0.6 });
        if (s === 0) out.push({ inst: 'bass', midi: bassOf(bar), dur: 12, vel: 0.7 });
        return out;
      }
      const drums = section !== 'C';
      if (drums) {
        if (s % 4 === 0) out.push({ inst: 'kick', vel: 1 });
        if (s === 4 || s === 12) out.push({ inst: 'snare', vel: 1 });
        if (lastBar && (s === 14 || (section === 'B' && s === 15))) out.push({ inst: 'snare', vel: 0.55 });
        if (section === 'A') {
          if (s % 4 === 2) out.push({ inst: 'hat', vel: 1 });
        } else out.push({ inst: 'hat', vel: s % 4 === 2 ? 1 : s % 2 === 0 ? 0.55 : 0.3 });
      } else {
        if (s % 4 === 2) out.push({ inst: 'hat', vel: 0.7 });
        if (s === 4 || s === 12) out.push({ inst: 'snare', vel: 0.45 });
        // 북이 돌아오기 직전: 스네어를 점점 세게 굴린다
        if (lastBar && s >= 8) out.push({ inst: 'snare', vel: 0.3 + 0.08 * (s - 8) });
      }
      if (section === 'C') {
        if (s === 0) out.push({ inst: 'bass', midi: bassOf(bar), dur: 14, vel: 0.8 });
      } else if (s % 2 === 0) out.push({ inst: 'bass', midi: bassOf(bar) + (s === 6 || s === 14 ? 12 : 0), dur: 1.6, vel: s % 4 === 0 ? 1 : 0.8 });
      if (section !== 'A' || s % 2 === 0) out.push({ inst: 'arp', midi: fold(song.root + 24 + note), dur: 1.2, vel: s % 4 === 0 ? 1 : 0.7 });
      if (section === 'B' && lead.has(bar * STEPS + s)) out.push({ inst: 'lead', ...lead.get(bar * STEPS + s), vel: 1 });
      return out;
    },
  };
}
