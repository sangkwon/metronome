// 소리에서 음 높이를 찾고 음이름으로 바꾼다. 화면이나 마이크와는 무관한 계산만 둔다.

export const A4 = { min: 430, max: 450, standard: 440 };
export const IN_TUNE_CENTS = 5;

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = { 'C♯': 'D♭', 'D♯': 'E♭', 'F♯': 'G♭', 'G♯': 'A♭', 'A♯': 'B♭' };
const A4_INDEX = 57; // C0부터 센 반음 수

const MIN_FREQUENCY = 26; // 피아노 가장 낮은 라(27.5Hz)보다 조금 아래
const MAX_FREQUENCY = 4600; // 피아노 가장 높은 도(4186Hz)보다 조금 위
const WINDOW_SECONDS = 0.15; // 가장 낮은 음도 네 주기 정도는 담겨야 한다
const MIN_LEVEL = 0.0006;
const MIN_CLARITY = 0.85; // 1이면 완전히 주기적인 소리
const FIRST_PEAK_RATIO = 0.9;
const REFINE_SECONDS = 0.025;
const BLOCK = 64;
const BURST_RATIO = 2;
const BURST_TAIL = 6; // 튄 부분 뒤에 남는 울림까지 뺄 블록 수
const SMOOTHING_FREQUENCY = 9000; // 가장 높은 음은 남고 그 배음은 거의 사라지는 값

// 가장 가까운 음과, 그 음에서 벗어난 정도(센트, 반음의 100분의 1)
export function noteFor(frequency, a4 = A4.standard) {
  const semitones = A4_INDEX + 12 * Math.log2(frequency / a4);
  const nearest = Math.round(semitones);
  const name = NAMES[((nearest % 12) + 12) % 12];
  return {
    name,
    flatName: FLAT_NAMES[name] ?? null,
    octave: Math.floor(nearest / 12),
    cents: (semitones - nearest) * 100,
  };
}

export function clampA4(value) {
  return Math.min(A4.max, Math.max(A4.min, Math.round(value)));
}

const centsBetween = (a, b) => Math.abs(1200 * Math.log2(a / b));
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];

// 자기상관으로 기본 주기를 찾는다(McLeod 방식).
// 스펙트럼의 가장 큰 봉우리를 고르는 방식과 달리 배음이 기본음보다 커도 옥타브를 잘 틀리지 않는다.
export class PitchDetector {
  #rate;
  #fft;
  #buffers;
  #input;
  #mask;

  constructor(sampleRate) {
    this.#rate = sampleRate;
    this.size = 2 ** Math.ceil(Math.log2(sampleRate * WINDOW_SECONDS));
    this.#fft = createFft(this.size * 2); // 뒤를 0으로 채워 앞뒤가 겹치지 않게 한다
    this.#buffers = Array.from({ length: 4 }, () => new Float64Array(this.size * 2));
    this.#input = new Float64Array(this.size);
    this.#mask = new Uint8Array(this.size);
  }

  // samples는 this.size개. 음이 뚜렷하지 않으면 null을 돌려준다.
  detect(samples) {
    if (!this.#prepare(samples)) return null;
    const similarity = this.#similarity();
    const lag = this.#period(similarity);
    return lag ? this.#rate / lag : null;
  }

  // 높은 배음을 깎고, 메트로놈의 "딱"처럼 잠깐 튀는 부분은 계산에서 빼도록 표시한다.
  #prepare(samples) {
    const { size } = this;
    const input = this.#input;
    const mean = samples.reduce((sum, v) => sum + v, 0) / size;
    for (let i = 0; i < size; i++) input[i] = samples[i] - mean;
    const width = Math.round(this.#rate / SMOOTHING_FREQUENCY);
    smooth(input, width);
    smooth(input, width);

    const levels = [];
    for (let start = 0; start < size; start += BLOCK) {
      let energy = 0;
      for (let i = start; i < start + BLOCK; i++) energy += input[i] ** 2;
      levels.push(Math.sqrt(energy / BLOCK));
    }
    // 낮은 음은 한 주기 안에서도 크기가 출렁이므로, 한 주기보다 긴 구간의 최댓값끼리 비교한다.
    const span = Math.ceil(this.#rate / MIN_FREQUENCY / BLOCK) + 1;
    let usual = Infinity;
    for (let from = 0; from + span <= levels.length; from++) {
      usual = Math.min(usual, Math.max(...levels.slice(from, from + span)));
    }
    if (usual < MIN_LEVEL) return false;

    const burst = levels.map((level) => level > usual * BURST_RATIO);
    let kept = 0;
    levels.forEach((_, block) => {
      const keep = !burst.slice(Math.max(0, block - BURST_TAIL), block + 2).includes(true);
      const [from, to] = [block * BLOCK, (block + 1) * BLOCK];
      this.#mask.fill(keep ? 1 : 0, from, to);
      if (keep) kept++;
      else input.fill(0, from, to);
    });
    return kept >= levels.length / 2;
  }

  // lag만큼 밀었을 때 원래 소리와 얼마나 같은지. -1~1
  // 뺀 부분은 겹친 양과 에너지 양쪽에서 모두 제외되므로 값을 낮추지 않는다.
  #similarity() {
    const { size } = this;
    const [real, imag, maskReal, maskImag] = this.#buffers;
    const length = real.length;

    this.#buffers.forEach((buffer) => buffer.fill(0));
    real.set(this.#input);
    this.#fft(real, imag);
    // 소리의 자기상관과, 겹친 구간의 에너지(제곱과 표시의 상관)를 함께 구한다.
    for (let i = 0; i < size; i++) {
      maskReal[i] = this.#mask[i];
      maskImag[i] = this.#input[i] ** 2;
    }
    this.#fft(maskReal, maskImag);
    const energy = new Float64Array(length);
    for (let i = 0; i < length; i++) {
      const j = (length - i) % length;
      // 실수 배열 두 개를 한 번에 변환했으므로 대칭을 이용해 나눈다.
      const [ar, ai] = [(maskReal[i] + maskReal[j]) / 2, (maskImag[i] - maskImag[j]) / 2];
      const [br, bi] = [(maskImag[i] + maskImag[j]) / 2, (maskReal[j] - maskReal[i]) / 2];
      energy[i] = 2 * (ar * br + ai * bi);
    }
    for (let i = 0; i < length; i++) {
      real[i] = real[i] ** 2 + imag[i] ** 2;
      imag[i] = energy[i];
    }
    // 둘 다 좌우 대칭인 실수라서 되돌린 결과도 실수부와 허수부에 따로 담긴다.
    this.#fft(real, imag);

    const lags = Math.min(size - 1, Math.ceil(this.#rate / MIN_FREQUENCY) + 1);
    const floor = imag[0] * 0.05;
    return Float64Array.from({ length: lags + 1 }, (_, lag) => (
      imag[lag] > floor ? (2 * real[lag]) / imag[lag] : 0
    ));
  }

  #period(similarity) {
    const peaks = [];
    let lag = 1;
    while (lag < similarity.length && similarity[lag] > 0) lag++;
    let best = 0;
    for (; lag < similarity.length - 1; lag++) {
      if (similarity[lag] > 0) {
        if (similarity[lag] > similarity[best] || best === 0) best = lag;
      } else if (best) {
        peaks.push(peakAt(similarity, best));
        best = 0;
      }
    }
    if (best && similarity[best] > similarity[best + 1]) peaks.push(peakAt(similarity, best));

    const usable = peaks.filter(({ lag: at }) => at >= this.#rate / MAX_FREQUENCY);
    const highest = Math.max(...usable.map(({ value }) => value));
    if (!(highest >= MIN_CLARITY)) return null;
    // 두 배, 세 배 주기에서도 똑같이 겹치므로 충분히 높은 것 중 첫 번째가 기본 주기다.
    // 주기가 짧을수록 봉우리가 표본 사이에 끼어 낮게 재지므로 기준도 낮춘다.
    const first = usable.find(({ lag: at, value }) => value >= highest * (FIRST_PEAK_RATIO - 1 / at)).lag;
    return this.#refine(similarity, first);
  }

  // 높은 음은 한 주기가 표본 몇 개뿐이라, 여러 주기 뒤의 봉우리로 재서 오차를 나눈다.
  #refine(similarity, first) {
    let period = first;
    const limit = Math.min(similarity.length - 2, this.#rate * REFINE_SECONDS);
    for (let count = 2; count * period < limit; count *= 2) {
      const center = Math.round(count * period);
      const reach = Math.max(1, Math.floor(period / 4));
      let best = center;
      for (let lag = center - reach; lag <= Math.min(limit, center + reach); lag++) {
        if (similarity[lag] > similarity[best]) best = lag;
      }
      if (similarity[best] < MIN_CLARITY) break;
      period = peakAt(similarity, best).lag / count;
    }
    return period;
  }
}

// 앞뒤 width개의 평균으로 바꾼다.
function smooth(values, width) {
  const source = values.slice();
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += source[i] - (i >= width ? source[i - width] : 0);
    values[i] = sum / width;
  }
}

// 표본 사이에 있는 실제 꼭짓점을 포물선으로 어림한다.
function peakAt(values, index) {
  const [left, middle, right] = [values[index - 1], values[index], values[index + 1]];
  const curve = left - 2 * middle + right;
  const shift = curve < 0 ? (left - right) / (2 * curve) : 0;
  return { lag: index + shift, value: middle - ((left - right) * shift) / 4 };
}

// 잡음이나 순간적인 오류에 바늘이 튀지 않게, 최근 측정값이 서로 맞을 때만 음으로 인정한다.
export class PitchTracker {
  #recent = [];

  add(frequency) {
    this.#recent.push(frequency);
    if (this.#recent.length > 5) this.#recent.shift();
    if (!frequency) return null;
    const agreeing = this.#recent.filter((other) => other && centsBetween(other, frequency) < 50);
    return agreeing.length >= 3 ? median(agreeing) : null;
  }

  reset() {
    this.#recent = [];
  }
}

// 길이가 2의 거듭제곱인 배열을 제자리에서 변환하는 함수를 만든다.
function createFft(size) {
  const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / size));
  const sin = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / size));
  const reversed = new Uint32Array(size);
  for (let i = 1; i < size; i++) reversed[i] = (reversed[i >> 1] >> 1) | (i & 1 ? size >> 1 : 0);

  return (real, imag) => {
    for (let i = 0; i < size; i++) {
      const j = reversed[i];
      if (j > i) {
        [real[i], real[j]] = [real[j], real[i]];
        [imag[i], imag[j]] = [imag[j], imag[i]];
      }
    }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (half * 2);
      for (let start = 0; start < size; start += half * 2) {
        for (let k = 0; k < half; k++) {
          const a = start + k;
          const b = a + half;
          const c = cos[k * step];
          const s = sin[k * step];
          const re = real[b] * c + imag[b] * s;
          const im = imag[b] * c - real[b] * s;
          real[b] = real[a] - re;
          imag[b] = imag[a] - im;
          real[a] += re;
          imag[a] += im;
        }
      }
    }
  };
}
