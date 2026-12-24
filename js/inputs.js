// 튜너가 들을 소리 입력을 고르고 기억한다. 입력 하나는 장치와, 그 장치 안의 채널로 정해진다.

import { localize, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = 'metronome-tuner-input';

// 브라우저가 한 장치에서 넘겨주는 채널은 많아야 둘이다.
export const MAX_CHANNELS = 2;
// id가 비면 시스템 기본 장치, channel이 null이면 소리가 더 큰 채널을 듣는다. label은 장치 이름이다.
export const DEFAULT_INPUT = { id: '', channel: null, label: '' };

export const isSameInput = (a, b) => a.id === b.id && a.channel === b.channel;

const nameOf = ({ channel, label }) => (channel === null ? label : t('inputChannel', channel + 1, label));
const valueOf = ({ id, channel }) => (id ? `${id}/${channel ?? ''}` : '');
// 크롬은 USB 장치 이름 뒤에 제품 번호를 붙인다.
const cleanName = (label) => label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '');

let choice = load();
let inputs = []; // 이름을 알 수 있는 입력
let shown = choice;

export const chosenInput = () => choice;

function load() {
  try {
    const { id, channel, label } = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof id !== 'string' || !id || typeof label !== 'string') return DEFAULT_INPUT;
    return { id, channel: Number.isInteger(channel) && channel >= 0 && channel < MAX_CHANNELS ? channel : null, label };
  } catch {
    return DEFAULT_INPUT;
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
  } catch {
    // 저장이 막혀 있어도 이번에는 고른 입력으로 동작한다.
  }
}

function inputsOf(device) {
  const label = cleanName(device.label);
  const channels = Math.min(MAX_CHANNELS, device.getCapabilities?.().channelCount?.max ?? 1);
  if (channels < 2) return [{ id: device.deviceId, channel: null, label }];
  return Array.from({ length: channels }, (_, channel) => ({ id: device.deviceId, channel, label }));
}

// 장치 이름은 마이크를 한 번 허용한 뒤에만 알 수 있다.
async function refresh() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    inputs = devices
      // 크롬이 따로 넣어 주는 '기본 장치' 항목은 우리의 '기본 입력'과 겹친다.
      .filter(({ kind, deviceId, label }) => (
        kind === 'audioinput' && label && !['default', 'communications'].includes(deviceId)
      ))
      .flatMap(inputsOf);
  } catch {
    inputs = [];
  }
  render();
}

function render() {
  const options = [new Option(t('defaultInput'), ''), ...inputs.map((input) => new Option(nameOf(input), valueOf(input)))];
  if (choice.id && !inputs.some((input) => isSameInput(input, choice))) {
    options.push(new Option(inputs.length ? `${nameOf(choice)} (${t('notConnected')})` : nameOf(choice), valueOf(choice)));
  }
  if (!inputs.length) {
    const hint = new Option(t('inputHint'), 'hint');
    hint.disabled = true;
    options.push(hint);
  }
  $('tuner-input').replaceChildren(...options);
  $('tuner-input').value = valueOf(shown);
}

// 지금 실제로 듣고 있는 입력을 목록에 표시한다. 꺼져 있으면 고른 입력을 넘긴다.
export function showInput(input) {
  shown = input;
  render();
  refresh();
}

export function onInputChosen(listener) {
  $('tuner-input').addEventListener('change', ({ target }) => {
    choice = inputs.find((input) => valueOf(input) === target.value)
      ?? (target.value === '' ? DEFAULT_INPUT : choice);
    shown = choice;
    save();
    render();
    listener();
  });
}

navigator.mediaDevices?.addEventListener('devicechange', refresh);
localize(render);
refresh();
