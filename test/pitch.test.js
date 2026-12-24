import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderClicks } from '../js/clicks.js';
import { PitchDetector, PitchTracker, clampA4, noteFor } from '../js/pitch.js';

const RATE = 48000;
const STEP = RATE * 0.05;
const cents = (measured, expected) => 1200 * Math.log2(measured / expected);
const pitchOf = (midi) => 440 * 2 ** ((midi - 69) / 12);

// harmonics는 기본음부터 차례로 각 배음의 크기
function tone(frequency, harmonics, seconds = 0.8) {
  return Float32Array.from({ length: RATE * seconds }, (_, i) => harmonics.reduce((sum, level, h) => {
    const partial = frequency * (h + 1);
    return partial < RATE / 2 ? sum + 0.1 * level * Math.sin((2 * Math.PI * partial * i) / RATE + h) : sum;
  }, 0));
}

function addClicks(samples, every, level) {
  const buffers = renderClicks({
    sampleRate: RATE,
    createBuffer: (channels, length) => {
      const data = new Float32Array(length);
      return { getChannelData: () => data };
    },
  });
  const click = buffers.accent.getChannelData(0);
  for (let start = 0; start < samples.length; start += Math.round(every * RATE)) {
    for (let i = 0; i < click.length && start + i < samples.length; i++) samples[start + i] += click[i] * level;
  }
  return samples;
}

function listen(samples) {
  const detector = new PitchDetector(RATE);
  const tracker = new PitchTracker();
  const heard = [];
  for (let start = 0; start + detector.size <= samples.length; start += STEP) {
    heard.push(tracker.add(detector.detect(samples.subarray(start, start + detector.size))));
  }
  return heard.slice(4); // 처음 몇 번은 음이 안정됐는지 확인하는 구간
}

function assertHeard(samples, frequency, tolerance) {
  const heard = listen(samples).filter(Boolean);
  assert.ok(heard.length > 0, `${frequency}Hz를 듣지 못함`);
  for (const measured of heard) {
    const error = cents(measured, frequency);
    assert.ok(Math.abs(error) < tolerance, `${frequency.toFixed(1)}Hz가 ${measured.toFixed(1)}Hz로 들림`);
  }
}

test('주파수를 음이름, 옥타브, 센트로 바꾼다', () => {
  const names = (frequency, a4) => {
    const { name, octave } = noteFor(frequency, a4);
    return name + octave;
  };
  assert.equal(names(440), 'A4');
  assert.equal(names(261.63), 'C4');
  assert.equal(names(246.94), 'B3');
  assert.equal(names(27.5), 'A0');
  assert.equal(names(4186), 'C8');
  assert.equal(names(466.16), 'A♯4');
  assert.equal(noteFor(466.16).flatName, 'B♭');
  assert.ok(Math.abs(noteFor(442).cents - 7.85) < 0.01);
});

test('기준음을 바꾸면 모든 음의 기준이 함께 움직인다', () => {
  assert.equal(noteFor(442, 442).cents, 0);
  assert.ok(Math.abs(noteFor(440, 442).cents + 7.85) < 0.01);
  assert.ok(Math.abs(noteFor(221, 442).cents) < 1e-9);
  // 같은 450Hz라도 기준에 따라 가장 가까운 음이 달라진다.
  assert.equal(noteFor(450, 430).name, 'A♯');
  assert.equal(noteFor(450, 440).name, 'A');
  assert.equal(clampA4(400), 430);
  assert.equal(clampA4(500), 450);
});

for (const [name, harmonics] of [
  ['순음', [1]],
  ['배음이 고른 소리', [1, 0.8, 0.6, 0.5, 0.4, 0.3]],
  ['홀수 배음만 센 소리', [1, 0.05, 0.7, 0.03, 0.5]],
  ['둘째 배음이 더 큰 소리', [0.3, 1, 0.2, 0.4, 0.1]],
  ['셋째 배음이 더 큰 소리', [0.3, 0.4, 1, 0.4, 0.3]],
]) {
  test(`${name}: 피아노 전 음역에서 옥타브를 틀리지 않고 1센트 안으로 잰다`, () => {
    for (let midi = 21; midi <= 108; midi += 3) assertHeard(tone(pitchOf(midi) * 1.007, harmonics), pitchOf(midi) * 1.007, 1);
  });
}

test('작은 마이크가 기본음을 거의 못 잡아도 저음 악기의 옥타브를 맞힌다', () => {
  // 베이스 E1·A1, 첼로 C2, 기타 E2
  for (const frequency of [41.2, 55, 65.41, 82.41]) assertHeard(tone(frequency, [0.02, 1, 0.8, 0.6, 0.4]), frequency, 1);
});

test('메트로놈이 함께 울려도 악기 음을 읽는다', () => {
  for (const frequency of [65.41, 196, 440, 1318.5]) {
    assertHeard(addClicks(tone(frequency, [1, 0.8, 0.6, 0.4]), 0.5, 0.5), frequency, 5);
  }
});

test('메트로놈 소리만 있거나 조용하거나 잡음뿐이면 음으로 보지 않는다', () => {
  let seed = 1;
  const noise = Float32Array.from({ length: RATE * 2 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return 0.05 * (seed / 2 ** 31);
  });
  const nothing = (samples) => assert.ok(listen(samples).every((heard) => heard === null));
  nothing(new Float32Array(RATE));
  nothing(noise);
  for (const every of [0.24, 0.5, 1]) nothing(addClicks(new Float32Array(RATE * 2), every, 0.8));
});
