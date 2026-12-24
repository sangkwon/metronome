// 마이크로 들은 음을 아날로그 계기로 보여 주는 튜너. 켜져 있는 동안에만 마이크를 쓴다.
import {
  DEFAULT_INPUT, MAX_CHANNELS, chosenInput, isSameInput, onInputChosen, showInput,
} from './inputs.js';
import { ledText, ledWidth } from './led.js';
import { A4, IN_TUNE_CENTS, PitchDetector, PitchTracker, clampA4, noteFor } from './pitch.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'metronome-tuner';

// 통화용 보정은 악기 소리를 잡음으로 보고 깎거나 크기를 바꾸므로 모두 끈다.
// 오디오 인터페이스의 2번 입력까지 받으려면 채널도 둘을 청해야 한다.
const SOUND = {
  echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: MAX_CHANNELS },
};
const MEASURE_MS = 50;
const TEXT_MS = 150; // 숫자는 읽을 수 있을 만큼만 자주 바꾼다
const HOLD_MS = 1200; // 소리가 끊겨도 마지막 음을 잠시 남긴다

const ERRORS = {
  NotAllowedError: '마이크를 쓸 수 없습니다. 브라우저 설정에서 이 사이트의 마이크를 허용한 뒤 다시 켜 주세요.',
  NotFoundError: '마이크를 찾을 수 없습니다. 마이크를 연결한 뒤 다시 켜 주세요.',
  NotReadableError: '마이크를 열 수 없습니다. 다른 앱이 쓰고 있다면 닫고 다시 켜 주세요.',
};

/* 마이크 */

function openStream({ id }) {
  return navigator.mediaDevices.getUserMedia({ audio: id ? { ...SOUND, deviceId: { exact: id } } : SOUND });
}

const isMissing = (error) => error.name === 'OverconstrainedError' || error.name === 'NotFoundError';

function loudness(samples) {
  let sum = 0;
  let squares = 0;
  for (const v of samples) {
    sum += v;
    squares += v * v;
  }
  return squares / samples.length - (sum / samples.length) ** 2;
}

// 'statechange'를 보내고, 쓰던 장치가 사라지면 이어서 'lost'를 보낸다.
// on은 마이크가 실제로 열려 있는지를, input은 그때 듣고 있는 입력을 뜻한다.
class Microphone extends EventTarget {
  on = false;
  input = DEFAULT_INPUT;
  #context = null;
  #stream = null;
  #analysers = [];
  #detector = null;
  #samples = [];
  #request = 0;

  // 고른 장치가 없으면 기본 장치를 연다.
  async start(input) {
    this.stop();
    const request = this.#request;
    // iOS는 재생 전용으로 두면 마이크를 끊어 버린다.
    if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
    // 버튼을 누른 순간에 만들어야 iOS에서 바로 동작한다.
    const context = new AudioContext();
    this.#context = context;
    context.resume();

    try {
      if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError');
      let opened = input;
      const stream = await openStream(input).catch((error) => {
        if (!input.id || !isMissing(error) || request !== this.#request) throw error;
        opened = DEFAULT_INPUT;
        return openStream(opened);
      });
      if (request !== this.#request) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.#stream = stream;
      this.input = opened;
      this.#detector = new PitchDetector(context.sampleRate);
      const { size } = this.#detector;
      const splitter = new ChannelSplitterNode(context, { numberOfOutputs: MAX_CHANNELS });
      context.createMediaStreamSource(stream).connect(splitter);
      const channels = opened.channel === null ? Array.from({ length: MAX_CHANNELS }, (_, i) => i) : [opened.channel];
      this.#samples = channels.map(() => new Float32Array(size));
      this.#analysers = channels.map((channel) => {
        const analyser = new AnalyserNode(context, { fftSize: size });
        splitter.connect(analyser, channel);
        return analyser;
      });
      // 마이크를 뽑거나 권한을 거두면 화면도 꺼진 상태로 맞춘다.
      stream.getAudioTracks()[0].addEventListener('ended', () => {
        if (this.#stream !== stream) return;
        this.stop();
        this.dispatchEvent(new Event('lost'));
      });
    } catch (error) {
      if (request !== this.#request) return;
      this.stop();
      throw error;
    }
    this.on = true;
    this.dispatchEvent(new Event('statechange'));
  }

  stop() {
    this.#request++;
    if (!this.#context) return;
    this.#stream?.getTracks().forEach((track) => track.stop());
    this.#context.close();
    this.#context = null;
    this.#stream = null;
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    this.on = false;
    this.dispatchEvent(new Event('statechange'));
  }

  frequency() {
    this.#analysers.forEach((analyser, i) => analyser.getFloatTimeDomainData(this.#samples[i]));
    const loudest = this.#samples.reduce((a, b) => (loudness(b) > loudness(a) ? b : a));
    return this.#detector.detect(loudest);
  }
}

export const tuner = new Microphone();

/* 기준음 */

let a4 = loadA4();

function loadA4() {
  try {
    return clampA4(Number(localStorage.getItem(STORAGE_KEY)) || A4.standard);
  } catch {
    return A4.standard;
  }
}

$('a4').innerHTML = Array.from({ length: A4.max - A4.min + 1 }, (_, i) => A4.min + i)
  .map((hz) => `<option value="${hz}">${hz} Hz${hz === A4.standard ? ' (표준)' : ''}</option>`)
  .join('');
$('a4').value = a4;
$('a4').addEventListener('change', (event) => {
  a4 = Number(event.target.value);
  try {
    localStorage.setItem(STORAGE_KEY, a4);
  } catch {
    // 저장이 막혀 있어도 이번에는 고른 값으로 동작한다.
  }
});

/* 계기판 */

const FULL_SCALE = 45; // 50센트를 가리킬 때 바늘 각도
const REST = -53; // 소리가 없을 때 바늘이 쉬는 곳. 눈금 밖이라 낮은 음과 헷갈리지 않는다
const PIVOT = { x: 200, y: 250 };
const SCALE_RADIUS = 200;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STIFFNESS = 200;
const DAMPING = calm ? 30 : 19; // 실제 바늘처럼 살짝 지나쳤다가 멈춘다

const angleFor = (cents) => (Math.max(-50, Math.min(50, cents)) / 50) * FULL_SCALE;

function pointAt(cents, radius) {
  const angle = (angleFor(cents) * Math.PI) / 180;
  return `${(PIVOT.x + radius * Math.sin(angle)).toFixed(1)} ${(PIVOT.y - radius * Math.cos(angle)).toFixed(1)}`;
}

function arc(from, to, radius) {
  return `M${pointAt(from, radius)}A${radius} ${radius} 0 0 1 ${pointAt(to, radius)}`;
}

function buildDial() {
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const cents = i * 5 - 50;
    const major = cents % 25 === 0;
    const length = major ? 17 : cents % 10 === 0 ? 11 : 7;
    return `<path d="M${pointAt(cents, SCALE_RADIUS)}L${pointAt(cents, SCALE_RADIUS + length)}" stroke-width="${major ? 2.4 : 1.2}"/>`;
  });
  const labels = [-50, -25, 0, 25, 50].map((cents) => {
    const [x, y] = pointAt(cents, SCALE_RADIUS + 25).split(' ');
    return `<text x="${x}" y="${y}" transform="rotate(${angleFor(cents)} ${x} ${y})">${Math.abs(cents)}</text>`;
  });
  $('dial-scale').innerHTML = `<path class="zone" d="${arc(-IN_TUNE_CENTS, IN_TUNE_CENTS, SCALE_RADIUS - 6)}"/>`
    + `<path d="${arc(-50, 50, SCALE_RADIUS)}" stroke-width="1.6"/>${ticks.join('')}${labels.join('')}`;
}

/* 화면 */

const tracker = new PitchTracker();
let heard = null; // 마지막으로 들은 음의 주파수
let heardAt = 0;
let measuredAt = 0;
let writtenAt = 0;
let angle = REST;
let speed = 0;
let lastFrame = 0;
let frame = null;

const isInTune = (cents) => Math.abs(cents) <= IN_TUNE_CENTS;

// 색을 구분하기 어려워도 알 수 있게 상태를 글자로도 적는다.
function describe(cents) {
  if (isInTune(cents)) return '맞습니다';
  return cents > 0 ? '높습니다' : '낮습니다';
}

const caption = (text, x, y, size = 15) => `<text x="${x}" y="${y}" font-size="${size}">${text}</text>`;
const centered = (text, x, top, pitch) => ledText(text, x - ledWidth(text, pitch) / 2, top, pitch);

function drawNote({ name, flatName, octave }) {
  const [pitch, small, top] = flatName ? [6.2, 3.6, 194] : [7, 3.8, 201];
  const width = ledWidth(name, pitch);
  const left = 200 - (width + small * 1.5 + ledWidth(`${octave}`, small)) / 2;
  return ledText(name, left, top, pitch)
    + ledText(`${octave}`, left + width + small * 1.5, top + 7 * (pitch - small), small)
    + (flatName ? caption(`${flatName}${octave}`, 200, 257) : '');
}

function drawLed(note, cents) {
  if (!note) return tuner.on ? caption('소리를 들려주세요', 200, 232, 18) : '';
  const sign = Math.sign(cents);
  return centered(heard.toFixed(1), 80, 203, 3.6)
    + caption('Hz', 80, 251)
    + drawNote(note)
    + centered(`${['−', '', '+'][sign + 1]}${Math.abs(cents)}`, 320, 203, 3.6)
    + caption(`센트 ${describe(cents)}`, 320, 251);
}

function write(note) {
  const cents = note ? Math.round(note.cents) : null;
  $('tuner').classList.toggle('in-tune', note !== null && isInTune(cents));
  $('tuner').classList.toggle('off-tune', note !== null && !isInTune(cents));
  $('led').innerHTML = drawLed(note, cents);
  $('note').textContent = note ? `${note.name}${note.octave}` : '';
  $('note-flat').textContent = note?.flatName ? `${note.flatName}${note.octave}` : '';
  $('frequency').textContent = note ? `${heard.toFixed(1)} Hz` : '';
  $('cents').textContent = note ? `${Math.abs(cents)}센트` : '';
  if (note) $('deviation').textContent = describe(cents);
  else $('deviation').textContent = tuner.on ? '소리를 들려주세요' : '';
}

function measure(time) {
  measuredAt = time;
  const frequency = tracker.add(tuner.frequency());
  if (frequency) {
    heard = frequency;
    heardAt = time;
  } else if (time - heardAt > HOLD_MS) {
    heard = null;
  }
}

function moveNeedle(target, seconds) {
  // 화면이 느려도 튀지 않게 짧게 나눠 계산한다.
  const steps = Math.ceil(seconds / 0.004);
  const step = seconds / steps;
  for (let i = 0; i < steps; i++) {
    speed += (STIFFNESS * (target - angle) - DAMPING * speed) * step;
    angle += speed * step;
  }
  if (Math.abs(target - angle) < 0.02 && Math.abs(speed) < 0.05) {
    angle = target;
    speed = 0;
  }
  $('needle').setAttribute('transform', `rotate(${angle.toFixed(2)} ${PIVOT.x} ${PIVOT.y})`);
}

function draw(time) {
  frame = null;
  const seconds = Math.min(0.05, Math.max(0.001, (time - lastFrame) / 1000));
  lastFrame = time;

  if (tuner.on && time - measuredAt >= MEASURE_MS) measure(time);
  const note = heard ? noteFor(heard, a4) : null;
  if (time - writtenAt >= TEXT_MS) {
    writtenAt = time;
    write(note);
  }
  const target = note ? angleFor(note.cents) : REST;
  moveNeedle(target, seconds);
  if (tuner.on || angle !== target) requestDraw();
}

function requestDraw() {
  frame ??= requestAnimationFrame(draw);
}

/* 켜고 끄기 */

let starting = false;

async function toggle() {
  if (tuner.on || starting) {
    starting = false;
    tuner.stop();
    renderButton();
    return;
  }
  await open();
}

async function open() {
  $('tuner-error').hidden = true;
  const input = chosenInput();
  try {
    const opening = tuner.start(input);
    // 켜진 채로 입력을 바꾸면 start가 먼저 꺼짐을 알리므로, 여는 중이라는 표시는 그 뒤에 한다.
    starting = true;
    renderButton();
    await opening;
    if (tuner.on && input === chosenInput() && !isSameInput(tuner.input, input)) {
      showMessage(`고른 입력(${input.label})이 연결되어 있지 않아 기본 입력으로 듣고 있습니다.`);
    }
  } catch (error) {
    console.error(error);
    showMessage(ERRORS[error.name] ?? '튜너를 켤 수 없습니다. 페이지를 새로고침한 뒤 다시 켜 주세요.');
  }
}

function showMessage(text) {
  $('tuner-error').textContent = text;
  $('tuner-error').hidden = false;
}

function renderButton() {
  $('tuner-toggle').textContent = tuner.on || starting ? '튜너 끄기' : '튜너 켜기';
}

$('tuner-toggle').addEventListener('click', toggle);

onInputChosen(() => {
  if (tuner.on || starting) open();
});

tuner.addEventListener('lost', () => showMessage('듣고 있던 소리 입력의 연결이 끊겨 튜너를 껐습니다.'));

tuner.addEventListener('statechange', () => {
  starting = false;
  $('tuner').classList.toggle('on', tuner.on);
  heard = null;
  tracker.reset();
  renderButton();
  showInput(tuner.on ? tuner.input : chosenInput());
  write(null);
  requestDraw();
});

// 화면을 벗어나면 마이크를 놓는다. 보이지 않는 동안 계속 듣고 있지 않기 위해서다.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && tuner.on) tuner.stop();
});

buildDial();
moveNeedle(REST, 0.001);
renderButton();
write(null);
