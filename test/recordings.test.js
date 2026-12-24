import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { IN_TUNE_CENTS, PitchDetector, PitchTracker, noteFor } from '../js/pitch.js';

// recordings/<악기>/<음이름><옥타브>.wav: 기준음 440Hz로 조율하고 0.3초 뒤에 한 음을 낸 모노 16비트 녹음
const FOLDER = new URL('./recordings/', import.meta.url);
const ONSET = 0.3;
const STEP_SECONDS = 0.05;

function readWav(url) {
  const file = readFileSync(url);
  let format;
  for (let at = 12; at + 8 <= file.length;) {
    const id = file.toString('latin1', at, at + 4);
    const length = file.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      format = { channels: file.readUInt16LE(body + 2), rate: file.readUInt32LE(body + 4), bits: file.readUInt16LE(body + 14) };
      assert.deepEqual([format.channels, format.bits], [1, 16], '모노 16비트 WAV여야 함');
    } else if (id === 'data') {
      return {
        rate: format.rate,
        samples: Float32Array.from({ length: length / 2 }, (_, i) => file.readInt16LE(body + i * 2) / 32768),
      };
    }
    at = body + length + (length % 2);
  }
  throw new Error(`소리가 없는 파일: ${url}`);
}

// 재생 속도를 바꿔 음을 cents만큼 높이거나 낮춘다.
function detune({ rate, samples }, cents) {
  const speed = 2 ** (cents / 1200);
  return {
    rate,
    samples: Float32Array.from({ length: Math.floor((samples.length - 1) / speed) }, (_, i) => {
      const at = Math.floor(i * speed);
      const part = i * speed - at;
      return samples[at] * (1 - part) + samples[at + 1] * part;
    }),
  };
}

// 튜너처럼 0.05초마다 듣는다. time은 음을 낸 뒤 지난 시간(초)
function listen({ rate, samples }) {
  const detector = new PitchDetector(rate);
  const tracker = new PitchTracker();
  const heard = [];
  for (let end = detector.size; end <= samples.length; end += Math.round(rate * STEP_SECONDS)) {
    const frequency = tracker.add(detector.detect(samples.subarray(end - detector.size, end)));
    heard.push({ time: end / rate - ONSET, frequency, ...(frequency && noteFor(frequency)) });
  }
  return heard;
}

const averageCents = (heard) => {
  const settled = heard.filter(({ time }) => time > 1);
  return settled.reduce((sum, { cents }) => sum + cents, 0) / settled.length;
};

function assertNote(heard, note) {
  const first = heard.findIndex(({ frequency }) => frequency);
  assert.ok(first >= 0 && heard[first].time < 0.5, `${note}: 0.5초 안에 듣지 못함`);
  // 한 번 들은 뒤에는 소리가 줄어드는 동안에도 끊기거나 다른 음으로 바뀌지 않아야 한다.
  for (const { time, frequency, name, octave } of heard.slice(first)) {
    assert.equal(frequency && name + octave, note, `${time.toFixed(2)}초에 ${frequency ? `${frequency.toFixed(1)}Hz로 들림` : '소리를 놓침'}`);
  }
}

for (const instrument of readdirSync(FOLDER)) {
  for (const file of readdirSync(new URL(`${instrument}/`, FOLDER))) {
    const note = file.replace('.wav', '');
    const recording = readWav(new URL(`${instrument}/${file}`, FOLDER));

    test(`${instrument} ${note} 녹음: 음이름과 옥타브를 맞히고 맞는 음으로 본다`, () => {
      const heard = listen(recording);
      assertNote(heard, note);
      // 줄을 튕긴 직후에는 음이 실제로 조금 높으므로 잠시 뒤부터 잰다.
      for (const { time, cents } of heard.filter(({ time }) => time > 0.5)) {
        assert.ok(Math.abs(cents) <= IN_TUNE_CENTS, `${time.toFixed(2)}초에 ${cents.toFixed(1)}센트로 들림`);
      }
    });

    test(`${instrument} ${note} 녹음: 20센트 낮거나 높은 음을 그만큼 벗어난 것으로 잰다`, () => {
      const original = averageCents(listen(recording));
      for (const shift of [-20, 20]) {
        const heard = listen(detune(recording, shift));
        assertNote(heard, note);
        const measured = averageCents(heard) - original;
        assert.ok(Math.abs(measured - shift) < 0.5, `${shift}센트 옮긴 음을 ${measured.toFixed(2)}센트로 잼`);
      }
    });
  }
}
