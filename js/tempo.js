// 화면과 무관한 템포·박자 계산.

export const MIN_BPM = 30;
export const MAX_BPM = 250;

// from: 해당 기호로 표시하기 시작하는 BPM, bpm: 기호를 골랐을 때 설정되는 값
export const TEMPO_MARKS = [
  { name: 'Grave', korean: '그라베', from: 30, bpm: 35 },
  { name: 'Largo', korean: '라르고', from: 40, bpm: 50 },
  { name: 'Larghetto', korean: '라르게토', from: 60, bpm: 63 },
  { name: 'Adagio', korean: '아다지오', from: 66, bpm: 70 },
  { name: 'Andante', korean: '안단테', from: 76, bpm: 92 },
  { name: 'Moderato', korean: '모데라토', from: 108, bpm: 112 },
  { name: 'Allegretto', korean: '알레그레토', from: 114, bpm: 116 },
  { name: 'Allegro', korean: '알레그로', from: 120, bpm: 138 },
  { name: 'Vivace', korean: '비바체', from: 156, bpm: 166 },
  { name: 'Presto', korean: '프레스토', from: 176, bpm: 184 },
  { name: 'Prestissimo', korean: '프레스티시모', from: 200, bpm: 208 },
];

// ticks: 한 마디에서 울리는 횟수
// ticksPerBeat: BPM 기준 음표 하나에 울리는 횟수 (6/8은 점4분음표 하나에 3번)
export const METERS = [
  { id: '2/4', ticks: 2, ticksPerBeat: 1, note: 'quarter' },
  { id: '3/4', ticks: 3, ticksPerBeat: 1, note: 'quarter' },
  { id: '4/4', ticks: 4, ticksPerBeat: 1, note: 'quarter' },
  { id: '5/4', ticks: 5, ticksPerBeat: 1, note: 'quarter' },
  { id: '2/2', ticks: 2, ticksPerBeat: 1, note: 'half' },
  { id: '6/8', ticks: 6, ticksPerBeat: 3, note: 'dotted-quarter' },
  { id: '9/8', ticks: 9, ticksPerBeat: 3, note: 'dotted-quarter' },
  { id: '12/8', ticks: 12, ticksPerBeat: 3, note: 'dotted-quarter' },
];

export const NOTE_NAMES = {
  quarter: '4분음표',
  half: '2분음표',
  'dotted-quarter': '점4분음표',
};

export function clampBpm(value) {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value)));
}

export function markForBpm(bpm) {
  return TEMPO_MARKS.findLast((mark) => bpm >= mark.from) ?? TEMPO_MARKS[0];
}

export function secondsPerTick(bpm, meter) {
  return 60 / bpm / meter.ticksPerBeat;
}

// 마디의 첫 박, 기준 음표의 시작, 그 사이의 작은 박을 구분한다.
export function tickLevel(meter, tick) {
  if (tick === 0) return 'accent';
  return tick % meter.ticksPerBeat === 0 ? 'beat' : 'sub';
}

const TAP_TIMEOUT_MS = 2200; // 가장 느린 30 BPM의 간격(2초)보다 조금 길게
const MAX_TAPS = 8;
const TEMPO_CHANGE_RATIO = 1.35;

export class TapTempo {
  #taps = [];

  // 탭 시각(ms)을 받아 BPM을 돌려준다. 첫 탭이면 null.
  tap(time) {
    const last = this.#taps.at(-1);
    if (last === undefined || time - last > TAP_TIMEOUT_MS) {
      this.#taps = [time];
      return null;
    }

    const interval = time - last;
    if (interval <= 0) return null;

    if (this.#taps.length > 1) {
      const ratio = interval / this.#averageInterval();
      // 치는 속도가 확 바뀌면 이전 탭과 섞지 않고 새로 잰다.
      if (ratio > TEMPO_CHANGE_RATIO || ratio < 1 / TEMPO_CHANGE_RATIO) {
        this.#taps = [last];
      }
    }

    this.#taps.push(time);
    if (this.#taps.length > MAX_TAPS) this.#taps.shift();
    return clampBpm(60000 / this.#averageInterval());
  }

  #averageInterval() {
    return (this.#taps.at(-1) - this.#taps[0]) / (this.#taps.length - 1);
  }
}
