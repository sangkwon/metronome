// 탭이 뒤로 가면 메인 스레드의 타이머가 느려지므로 워커에서 신호를 보낸다.
let timer = null;

self.onmessage = ({ data }) => {
  clearInterval(timer);
  timer = data === 'start' ? setInterval(() => self.postMessage(null), 25) : null;
};
