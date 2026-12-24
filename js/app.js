import { Metronome } from './engine.js';
import { language, localize, setLanguage, setText, t } from './i18n.js';
import { STRINGS } from './strings.js';
import {
  MAX_BPM, METERS, MIN_BPM, TEMPO_MARKS, TapTempo, clampBpm, markForBpm, tickLevel,
} from './tempo.js';
import { tuner } from './tuner.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'metronome-settings';

const settings = loadSettings();
const metronome = new Metronome(settings);
const tapTempo = new TapTempo();

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch {
    // 저장소를 쓸 수 없거나 값이 깨졌으면 기본값으로 시작한다.
  }
  return {
    bpm: Number.isFinite(saved.bpm) ? clampBpm(saved.bpm) : 92,
    meter: METERS.find((meter) => meter.id === saved.meter) ?? METERS.find((meter) => meter.id === '4/4'),
    volume: Number.isFinite(saved.volume) ? Math.min(1, Math.max(0, saved.volume)) : 0.8,
  };
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, meter: settings.meter.id }));
  } catch {
    // 저장이 막힌 환경에서도 연습은 계속할 수 있다.
  }
}

// 마우스로 고른 뒤에는 단축키가 목록이 아니라 메트로놈을 움직이게 한다.
function releaseAfterPick(select) {
  let pickedByPointer = false;
  select.addEventListener('pointerdown', () => { pickedByPointer = true; });
  select.addEventListener('keydown', () => { pickedByPointer = false; });
  select.addEventListener('change', () => { if (pickedByPointer) select.blur(); });
}

/* 언어 */

// 읽을 수 없는 언어로 열렸어도 찾을 수 있게 언어 이름은 번역하지 않는다.
$('language').innerHTML = Object.entries(STRINGS)
  .map(([code, { languageName }]) => `<option value="${code}" lang="${code}">${languageName}</option>`)
  .join('');
$('language').value = language;
$('language').addEventListener('change', (event) => setLanguage(event.target.value));
releaseAfterPick($('language'));

/* 템포 */

function setBpm(value, { keepInput = false } = {}) {
  settings.bpm = clampBpm(value);
  metronome.setBpm(settings.bpm);
  saveSettings();
  renderBpm(keepInput);
}

function renderBpm(keepInput = false) {
  const { bpm } = settings;
  if (!keepInput) $('bpm').value = bpm;
  $('bpm-slider').value = bpm;
  $('bpm-slider').style.setProperty('--fill', `${((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100}%`);
  $('mark').value = markForBpm(bpm).name;
  $('weight').setAttribute('transform', `translate(0 ${weightY(bpm) + 7})`);
}

// 실제 메트로놈처럼 추가 위로 갈수록 느리다.
function weightY(bpm) {
  return 88 + (Math.log(bpm / MIN_BPM) / Math.log(MAX_BPM / MIN_BPM)) * 224;
}

function buildScale() {
  const marks = [30, 40, 50, 63, 80, 100, 126, 160, 200, 250];
  $('scale').innerHTML = marks.map((bpm, i) => {
    const y = weightY(bpm);
    const half = 35 + ((y - 72) / 256) * 12;
    const left = i % 2 === 0;
    const edge = left ? 200 - half : 200 + half;
    const inner = left ? 194 : 206;
    return `<path d="M${edge} ${y + 8}H${inner}" stroke="#2b1a10" stroke-width="1"/>`
      + `<text x="${left ? 193 : 207}" y="${y + 5}" text-anchor="${left ? 'end' : 'start'}">${bpm}</text>`;
  }).join('');
}

$('bpm-slider').min = MIN_BPM;
$('bpm-slider').max = MAX_BPM;
localize(() => {
  $('bpm-range').textContent = t('bpmRange', MIN_BPM, MAX_BPM);
  $('mark').innerHTML = TEMPO_MARKS
    .map(({ name }) => `<option value="${name}">${name} ${t('marks')[name] ?? ''}</option>`)
    .join('');
  $('mark').value = markForBpm(settings.bpm).name;
});

$('bpm-slider').addEventListener('input', (event) => setBpm(event.target.valueAsNumber));
$('mark').addEventListener('change', (event) => {
  setBpm(TEMPO_MARKS.find((mark) => mark.name === event.target.value).bpm);
});
releaseAfterPick($('mark'));
$('slower').addEventListener('click', () => setBpm(settings.bpm - 1));
$('faster').addEventListener('click', () => setBpm(settings.bpm + 1));

$('bpm').addEventListener('focus', (event) => event.target.select());
$('bpm').addEventListener('input', (event) => {
  event.target.value = event.target.value.replace(/\D/g, '');
  const value = Number(event.target.value);
  // 입력하는 도중의 값(예: 120의 12)은 범위 밖이라 적용되지 않는다.
  if (value >= MIN_BPM && value <= MAX_BPM) setBpm(value, { keepInput: true });
});
$('bpm').addEventListener('change', (event) => {
  setBpm(Number(event.target.value) || settings.bpm);
});
$('bpm').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) event.target.blur();
});

/* 탭 */

let tapFlash;

function tap(time) {
  const bpm = tapTempo.tap(time);
  if (bpm) {
    setBpm(bpm);
    delete $('tap-hint').dataset.i18n;
    $('tap-hint').textContent = `${bpm} BPM`;
  } else {
    setText($('tap-hint'), 'tapMore');
  }
  $('tap').classList.add('hit');
  clearTimeout(tapFlash);
  tapFlash = setTimeout(() => $('tap').classList.remove('hit'), 90);
}

$('tap').addEventListener('pointerdown', (event) => {
  if (event.button === 0) tap(event.timeStamp);
});
// 포인터 없이 누른 경우(스크린 리더, 키보드)만 여기서 센다.
$('tap').addEventListener('click', (event) => {
  if (event.detail === 0) tap(event.timeStamp);
});

/* 박자 */

$('meters').insertAdjacentHTML('beforeend', METERS.map(({ id }) => {
  const [top, bottom] = id.split('/');
  return `<label><input type="radio" name="meter" value="${id}">`
    + `<span aria-hidden="true">${top}<br>${bottom}</span></label>`;
}).join(''));

localize(() => {
  for (const input of $('meters').querySelectorAll('input')) input.ariaLabel = t('meter', ...input.value.split('/'));
});

$('meters').addEventListener('change', (event) => {
  settings.meter = METERS.find((meter) => meter.id === event.target.value);
  metronome.setMeter(settings.meter);
  saveSettings();
  renderMeter();
});

function renderMeter() {
  const { meter } = settings;
  document.querySelector(`[name="meter"][value="${meter.id}"]`).checked = true;
  $('note-icon').setAttribute('href', `#note-${meter.note}`);
  setText($('note-name'), meter.note);
  $('beats').classList.toggle('dense', meter.ticks > 6);
  $('beats').replaceChildren(...Array.from({ length: meter.ticks }, (_, tick) => {
    const item = document.createElement('li');
    item.className = tickLevel(meter, tick);
    if (tick > 0 && meter.ticksPerBeat > 1 && item.className === 'beat') item.classList.add('group-start');
    item.textContent = tick + 1;
    return item;
  }));
  litBeat = null;
}

/* 볼륨 */

$('volume').addEventListener('input', (event) => {
  settings.volume = event.target.valueAsNumber / 100;
  metronome.setVolume(settings.volume);
  saveSettings();
  renderVolume();
});

function renderVolume() {
  const percent = Math.round(settings.volume * 100);
  $('volume').value = percent;
  $('volume').style.setProperty('--fill', `${percent}%`);
  $('volume-value').textContent = percent;
}

/* 시작, 일시정지, 이어서, 정지 */

const PLAY_LABELS = { stopped: 'start', playing: 'pause', paused: 'resume' };

async function togglePlay() {
  if (metronome.state === 'playing') {
    metronome.pause();
    return;
  }
  $('error').hidden = true;
  try {
    await metronome.play();
  } catch (error) {
    console.error(error);
    setText($('error'), 'soundError');
    $('error').hidden = false;
  }
}

$('play').addEventListener('click', togglePlay);
$('stop').addEventListener('click', () => metronome.stop());

document.addEventListener('keydown', (event) => {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;

  // 누르고 있으면 계속 바뀐다. 볼륨과 박자에 포커스가 있어도 위아래는 BPM, 좌우는 그 항목을 움직인다.
  const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
  if (step && !event.target.closest('select')) {
    event.preventDefault();
    setBpm(settings.bpm + step);
    return;
  }

  if (event.repeat) return;
  if (event.code === 'Space' && !event.target.closest('button, select')) {
    event.preventDefault();
    togglePlay();
  } else if (event.code === 'Escape') {
    metronome.stop();
  } else if (event.code === 'KeyT' && !event.target.closest('#bpm, select')) {
    tap(event.timeStamp);
  }
});

metronome.addEventListener('statechange', () => {
  setText($('play'), PLAY_LABELS[metronome.state]);
  $('stop').disabled = metronome.state === 'stopped';
  updateWakeLock();
  if (metronome.state === 'stopped') {
    showBeat(null);
    $('bars').textContent = 0;
  }
  requestDraw();
});

/* 연습하거나 조율하는 동안에는 화면이 꺼지지 않게 한다. */

let wakeLock = null;

const needsScreen = () => metronome.state === 'playing' || tuner.on;

async function updateWakeLock() {
  if (!navigator.wakeLock) return;
  if (!needsScreen()) {
    wakeLock?.release();
    wakeLock = null;
    return;
  }
  if (document.visibilityState !== 'visible' || (wakeLock && !wakeLock.released)) return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (needsScreen()) wakeLock = lock;
    else lock.release();
  } catch {
    // 절전 모드 등에서 거부되어도 소리에는 영향이 없다.
  }
}

document.addEventListener('visibilitychange', updateWakeLock);
tuner.addEventListener('statechange', updateWakeLock);

/* 박 표시와 진자 */

const SWING = matchMedia('(prefers-reduced-motion: reduce)').matches ? 5 : 21;
const SETTLE_MS = 90;

let litBeat = null;
let angle = 0;
let lastFrame = 0;
let frame = null;
let blend = 0; // 멈춘 각도에서 다시 흔들리기 시작할 때 1까지 올라간다

function showBeat(tick) {
  if (tick === litBeat) return;
  $('beats').children[litBeat]?.classList.remove('on');
  $('beats').children[tick]?.classList.add('on');
  litBeat = tick;
}

function requestDraw() {
  frame ??= requestAnimationFrame(draw);
}

function draw(time) {
  frame = null;
  const elapsed = Math.min(50, time - lastFrame);
  lastFrame = time;

  const playing = metronome.state === 'playing';
  const now = playing ? metronome.now() : null;
  let target = 0;

  if (now) {
    // 실제 메트로놈처럼 가운데를 지날 때 소리가 난다.
    target = SWING * Math.sin(Math.PI * now.position);
    if (now.meter === settings.meter) showBeat(now.tick);
    if ($('bars').textContent !== String(now.bar)) $('bars').textContent = now.bar;
  }

  blend = now ? Math.min(1, blend + elapsed / 250) : 0;
  const follow = Math.max(blend, 1 - Math.exp(-elapsed / SETTLE_MS));
  angle += (target - angle) * follow;
  if (!playing && Math.abs(angle) < 0.05) angle = 0;
  $('pendulum').style.transform = `rotate(${angle.toFixed(3)}deg)`;

  if (playing || angle !== 0) requestDraw();
}

buildScale();
renderBpm();
renderMeter();
renderVolume();
