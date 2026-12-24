// 앱 설치 버튼. 브라우저가 설치 창을 지원하면 그 창을 띄우고, 사파리에서는 방법을 안내한다.
import { setText } from './i18n.js';

const button = document.getElementById('install');
const guide = document.getElementById('install-guide');

const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const userAgent = navigator.userAgent;
// iPadOS의 사파리는 자신을 Mac으로 알린다.
const isIos = /iPhone|iPad|iPod/.test(userAgent)
  || (userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const isMacSafari = !isIos && userAgent.includes('Macintosh') && /Version\/[\d.]+ Safari/.test(userAgent);

let installPrompt = null;

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  button.hidden = false;
});

window.addEventListener('appinstalled', () => {
  installPrompt = null;
  button.hidden = true;
});

button.addEventListener('click', () => {
  if (installPrompt) {
    // 설치 창은 이벤트 하나로 한 번만 띄울 수 있다.
    installPrompt.prompt();
    installPrompt = null;
    button.hidden = true;
    return;
  }
  setText(guide, isIos ? 'installIos' : 'installMac');
  guide.hidden = !guide.hidden;
  button.setAttribute('aria-expanded', String(!guide.hidden));
});

if (!installed && (isIos || isMacSafari)) {
  button.hidden = false;
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'install-guide');
}

navigator.serviceWorker?.register('sw.js').catch((error) => console.error(error));
