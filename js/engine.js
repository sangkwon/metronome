import { renderClicks } from './clicks.js';
import { secondsPerTick, tickLevel } from './tempo.js';

const LOOKAHEAD = 0.12; // 이만큼 앞의 소리까지 오디오 시계에 미리 예약한다
const START_DELAY = 0.08;
const LATE_LIMIT = 0.03; // 이보다 늦은 소리는 울리지 않고 박만 센다

export class Metronome extends EventTarget {
  state = 'stopped'; // 'stopped' | 'playing' | 'paused'
  #bpm;
  #meter;
  #volume;
  #context = null;
  #output = null;
  #clicks = null;
  #worker = null;
  #request = 0;

  #next = { bar: 0, tick: 0, position: 0 }; // 다음에 울릴 박
  #nextTime = 0;
  #events = []; // 예약했거나 지금 울리는 박

  constructor({ bpm, meter, volume }) {
    super();
    this.#bpm = bpm;
    this.#meter = meter;
    this.#volume = volume;
  }

  // 시작과 이어서 재생을 겸한다. 정지 상태면 첫 마디, 일시정지면 다음 박부터 울린다.
  async play() {
    if (this.state === 'playing') return;
    const request = ++this.#request;
    this.#setup();
    await this.#context.resume();
    if (request !== this.#request || this.state === 'playing') return;

    this.#events = [];
    this.#nextTime = this.#context.currentTime + START_DELAY;
    this.#setState('playing');
    this.#worker.postMessage('start');
    this.#schedule();
  }

  pause() {
    if (this.state !== 'playing') return;
    const upcoming = this.#cancelUpcoming();
    if (upcoming) this.#next = { bar: upcoming.bar, tick: upcoming.tick, position: upcoming.position };
    this.#worker.postMessage('stop');
    this.#setState('paused');
  }

  stop() {
    this.#request++;
    if (this.state === 'stopped') return;
    this.#cancelUpcoming();
    this.#events = [];
    this.#next = { bar: 0, tick: 0, position: 0 };
    this.#worker.postMessage('stop');
    this.#setState('stopped');
  }

  setBpm(bpm) {
    this.#bpm = bpm;
    const last = this.#events.at(-1);
    if (this.state !== 'playing' || !last) return;
    // 느린 템포에서 다음 박을 기다리지 않고 바로 새 간격을 적용한다.
    this.#nextTime = Math.max(last.time + this.#secondsFor(last), this.#context.currentTime + 0.02);
  }

  // 재생 중에 박자를 바꾸면 다음 박이 새 박자의 첫 박이 된다.
  setMeter(meter) {
    this.#meter = meter;
    this.#next.tick = 0;
    this.#next.position = Math.ceil(this.#next.position - 1e-6);
  }

  setVolume(volume) {
    this.#volume = volume;
    if (this.#output) {
      this.#output.gain.setTargetAtTime(volume ** 2, this.#context.currentTime, 0.01);
    }
  }

  // 지금 귀에 들리는 박. position은 기준 음표 단위로 계속 늘어나는 값이다.
  now() {
    if (!this.#context || !this.#events.length) return null;
    const time = this.#context.currentTime - (this.#context.outputLatency || 0);
    const index = this.#events.findLastIndex((event) => event.time <= time);
    if (index < 0) return null;

    const event = this.#events[index];
    const end = this.#events[index + 1]?.time ?? event.time + this.#secondsFor(event);
    const progress = Math.min(1, (time - event.time) / (end - event.time));
    return { ...event, position: event.position + progress / event.meter.ticksPerBeat };
  }

  #secondsFor(event) {
    return secondsPerTick(this.#bpm, event.meter);
  }

  #setup() {
    if (this.#context) return;
    // iOS에서 무음 스위치가 켜져 있어도 소리가 나게 한다.
    // 튜너가 마이크를 쓰는 중이면 그대로 둔다. 재생 전용으로 바꾸면 마이크가 끊긴다.
    const session = navigator.audioSession;
    if (session && session.type !== 'play-and-record') session.type = 'playback';

    this.#context = new AudioContext({ latencyHint: 'interactive' });
    this.#output = this.#context.createGain();
    this.#output.gain.value = this.#volume ** 2;
    this.#output.connect(this.#context.destination);
    this.#clicks = renderClicks(this.#context);

    // 전화 등으로 오디오가 끊기면 화면도 일시정지로 맞춘다.
    this.#context.addEventListener('statechange', () => {
      if (this.#context.state !== 'running') this.pause();
    });

    this.#worker = new Worker(new URL('./timer-worker.js', import.meta.url));
    this.#worker.onmessage = () => this.#schedule();
  }

  #schedule() {
    if (this.state !== 'playing') return;
    const now = this.#context.currentTime;

    while (this.#nextTime < now + LOOKAHEAD) {
      const event = { ...this.#next, time: this.#nextTime, meter: this.#meter, source: null };
      if (event.time > now - LATE_LIMIT) event.source = this.#playClick(event);
      this.#events.push(event);
      this.#advance();
      this.#nextTime += this.#secondsFor(event);
    }

    // 화면 표시에 필요한 최근 박만 남긴다.
    const recent = this.#events.findIndex((event) => event.time > now - 3);
    if (recent > 0) this.#events.splice(0, recent);
  }

  #playClick(event) {
    const source = this.#context.createBufferSource();
    source.buffer = this.#clicks[tickLevel(event.meter, event.tick)];
    source.connect(this.#output);
    source.start(event.time);
    return source;
  }

  #advance() {
    const { bar, tick, position } = this.#next;
    const barEnded = tick + 1 >= this.#meter.ticks;
    this.#next = {
      bar: barEnded ? bar + 1 : bar,
      tick: barEnded ? 0 : tick + 1,
      position: position + 1 / this.#meter.ticksPerBeat,
    };
  }

  // 아직 울리지 않은 소리를 취소하고, 그중 첫 박을 돌려준다.
  #cancelUpcoming() {
    const now = this.#context.currentTime;
    const upcoming = this.#events.filter((event) => event.time > now);
    upcoming.forEach((event) => event.source?.stop());
    this.#events = this.#events.filter((event) => event.time <= now);
    return upcoming[0];
  }

  #setState(state) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}
