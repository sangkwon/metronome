// 화면의 언어를 정하고 바꾼다.
// data-i18n은 글, data-i18n-label은 aria-label, data-i18n-title은 title에 들어갈 문구의 이름이다.
import { STRINGS, matchLanguage } from './strings.js';

const STORAGE_KEY = 'metronome-language';
const renderers = [];

export let language = loadLanguage();

function loadLanguage() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && Object.hasOwn(STRINGS, saved)) return saved;
  } catch {
    // 저장소를 쓸 수 없으면 브라우저 언어를 따른다.
  }
  return matchLanguage(navigator.languages);
}

export function t(key, ...values) {
  const text = STRINGS[language][key];
  return typeof text === 'function' ? text(...values) : text;
}

// 언어가 바뀌면 이 글도 따라 바뀐다.
export function setText(element, key) {
  element.dataset.i18n = key;
  element.textContent = t(key);
}

// 지금 한 번, 그리고 언어가 바뀔 때마다 부른다.
export function localize(render) {
  renderers.push(render);
  render();
}

export function setLanguage(code) {
  language = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // 저장이 막혀 있어도 이번에는 고른 언어로 보여 준다.
  }
  renderers.forEach((render) => render());
}

localize(() => {
  document.documentElement.lang = language;
  document.title = t('title');
  document.querySelector('meta[name="description"]').content = t('description');
  document.querySelector('link[rel="manifest"]').href = t('manifest');
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-label]')) element.ariaLabel = t(element.dataset.i18nLabel);
  for (const element of document.querySelectorAll('[data-i18n-title]')) element.title = t(element.dataset.i18nTitle);
});
