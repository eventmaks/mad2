'use strict';

// Дек: играет записанный круг, умеет менять скорость, крутиться назад и тормозить, как пластинка
class Deck {
  constructor(audio, output) {
    this.audio = audio;
    this.gain = audio.createGain();
    this.low = audio.createBiquadFilter(); // ручка баса
    this.low.type = 'lowshelf';
    this.low.frequency.value = 180;
    this.analyser = audio.createAnalyser();
    this.analyser.fftSize = 1024;
    this.gain.connect(this.low).connect(this.analyser).connect(output);
    this.rate = 0;
    this.place = 0; // секунда круга в момент since
    this.since = 0;
  }

  get length() {
    return this.loop ? this.loop.forward.duration : 1;
  }

  get position() {
    const place = this.place + this.rate * (this.audio.currentTime - this.since);
    return ((place % this.length) + this.length) % this.length;
  }

  load(loop, index, rate = 1, place = 0) {
    this.release();
    this.loop = loop;
    this.index = index;
    this.place = place;
    this.since = this.audio.currentTime;
    this.rate = rate;
    this.begin();
  }

  // Запускает звук с текущего места в сторону вращения
  begin() {
    const back = this.rate < 0;
    const source = this.audio.createBufferSource();
    const fade = this.audio.createGain();
    source.buffer = back ? this.loop.backward : this.loop.forward;
    source.loop = true;
    source.playbackRate.value = Math.abs(this.rate);
    fade.gain.setValueAtTime(0, this.audio.currentTime);
    fade.gain.linearRampToValueAtTime(1, this.audio.currentTime + .006);
    source.connect(fade).connect(this.gain);
    source.start(0, back ? this.length - this.position : this.position);
    this.voice = { source, fade, back };
  }

  release(time = .012) {
    if (!this.voice) return;
    const { source, fade } = this.voice;
    fade.gain.setTargetAtTime(0, this.audio.currentTime, time / 3);
    source.stop(this.audio.currentTime + time * 2);
    source.onended = () => fade.disconnect();
    this.voice = null;
  }

  turn(rate) {
    if (!this.loop) return;
    this.place = this.position;
    this.since = this.audio.currentTime;
    this.rate = rate;
    if (!this.voice || (rate && rate < 0 !== this.voice.back)) {
      this.release();
      this.begin();
    } else this.voice.source.playbackRate.setTargetAtTime(Math.abs(rate), this.audio.currentTime, .006);
  }

  eject() {
    this.release(.05);
    this.rate = 0;
    this.loop = null;
  }
}

// Готовит круг к игре: обычная копия, копия задом наперёд, чтобы диск крутился в обе стороны, и форма звука для экрана
async function loadLoop(audio, beat) {
  const answer = await fetch('assets/beats/' + beat.file + '.mp3');
  if (!answer.ok) throw new Error(answer.status);
  const data = await answer.arrayBuffer();
  const track = await new Promise((done, fail) => { audio.decodeAudioData(data, done, fail); });
  const size = Math.min(track.length, Math.round(track.sampleRate * 960 / beat.tempo));
  const start = Math.min(track.length - size, Math.round(track.sampleRate * .026)); // тишина, которую добавляет mp3
  const [forward, backward] = [0, 1].map(() => audio.createBuffer(2, size, track.sampleRate));
  [0, 1].forEach(side => {
    const part = track.getChannelData(Math.min(side, track.numberOfChannels - 1)).slice(start, start + size);
    forward.getChannelData(side).set(part);
    backward.getChannelData(side).set(part.reverse());
  });
  const sound = forward.getChannelData(0), shape = new Float32Array(704), step = size / shape.length;
  for (let i = 0; i < shape.length; i++) {
    for (let n = Math.floor(i * step); n < (i + 1) * step && n < size; n += 4) shape[i] = Math.max(shape[i], Math.abs(sound[n]));
  }
  const peak = Math.max(...shape, .01);
  return { forward, backward, shape: shape.map(value => value / peak) };
}
