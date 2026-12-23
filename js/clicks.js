// 나무 메트로놈의 "딱" 소리를 합성한다. 음원 파일은 쓰지 않는다.

const VOICES = {
  accent: { modes: [2350, 3720, 5900], gain: 0.95 },
  beat: { modes: [1560, 2480, 4100], gain: 0.62 },
  sub: { modes: [1240, 2050, 3300], gain: 0.3 },
};

const DURATION = 0.07;
const MODE_LEVELS = [1, 0.55, 0.3];
const MODE_DECAYS = [0.011, 0.007, 0.004];
// 태엽 탈진기는 짧은 간격으로 두 번 부딪친다.
const IMPACTS = [
  { at: 0, level: 1 },
  { at: 0.008, level: 0.3 },
];

function createNoise() {
  let seed = 20261223;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return seed / 2 ** 31;
  };
}

function renderClick(context, { modes, gain }) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.ceil(DURATION * rate), rate);
  const data = buffer.getChannelData(0);
  const noise = createNoise();

  for (const { at, level } of IMPACTS) {
    for (let i = Math.round(at * rate); i < data.length; i++) {
      const t = i / rate - at;
      const attack = Math.min(1, t / 0.0004);
      let sample = noise() * 0.7 * Math.exp(-t / 0.0015);
      modes.forEach((frequency, m) => {
        sample += MODE_LEVELS[m] * Math.exp(-t / MODE_DECAYS[m]) * Math.sin(2 * Math.PI * frequency * t);
      });
      data[i] += sample * attack * level;
    }
  }

  const peak = data.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
  for (let i = 0; i < data.length; i++) data[i] *= gain / peak;
  return buffer;
}

export function renderClicks(context) {
  return Object.fromEntries(
    Object.entries(VOICES).map(([level, voice]) => [level, renderClick(context, voice)]),
  );
}
