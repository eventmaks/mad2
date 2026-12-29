'use strict';

// Экран «Музыка»: пульт, на котором можно играть. Звук в deck.js, объёмная картинка в pult.js, здесь они связаны
{
  const section = document.querySelector('#music');
  const pin = section.querySelector('.pin');
  const canvas = section.querySelector('canvas');
  const desk = section.querySelector('.desk');
  const list = section.querySelector('.styles');
  const note = section.querySelector('.note');
  const player = document.querySelector('.player');
  const live = document.querySelector('#live');
  const hint = note.innerHTML;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 699px)');
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const barLength = index => 240 / beats[index].tempo;

  const loops = [];
  const loop = index => (loops[index] ??= loadLoop(audio, beats[index]).catch(() => { loops[index] = null; }));

  let audio, master, pult;
  let decks = [];
  let mix = 0, mixTo = 0, mixSpeed = 1; // кроссфейдер: 0 слышен левый дек, 1 правый
  let main = 0;      // дек, который сейчас ведёт
  let held = null;   // что держит рука: диск, кроссфейдер или пэд
  let hover = -1;
  let order = 0;     // номер последнего нажатия: пока ритм готовится, могли нажать другой
  let seen = false, frame = 0, before = 0, open = null, slow = 0;
  const sway = { x: 0, y: 0, toX: 0, toY: 0 };

  const names = beats.map((beat, index) => {
    const name = document.createElement('button');
    name.type = 'button';
    name.textContent = beat.name;
    name.style.setProperty('--light', beat.color);
    name.setAttribute('aria-pressed', 'false');
    name.onclick = () => choose(index);
    list.append(name);
    return name;
  });

  const active = () => decks[main]?.loop && decks[main];

  function wake() {
    if (!audio) {
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // на iPhone звук идёт и в беззвучном режиме
      audio = new (window.AudioContext || window.webkitAudioContext)();
      master = audio.createDynamicsCompressor();
      master.threshold.value = -8;
      master.connect(audio.destination);
      decks = [new Deck(audio, master), new Deck(audio, master)];
    }
    audio.resume();
  }

  // Стиль из списка включается на свободном деке, кроссфейдер сам переезжает к нему
  function choose(index) {
    if (active()?.index === index && !active().braking) return stop();
    return start(index, active() ? 1 - main : 0);
  }

  function press(index, side) {
    if (phone.matches) return choose(index); // на телефоне виден один дек, камера сама переедет ко второму
    if (decks[side]?.loop && decks[side].index === index && !decks[side].braking) return brake(side);
    return start(index, side);
  }

  function toggle(side) {
    if (decks[side]?.loop && !decks[side].braking) brake(side);
    else start(decks[side]?.index ?? side * 3, side);
  }

  async function start(index, side) {
    wake();
    const ticket = order += 1;
    names[index].classList.add('wait');
    const record = await loop(index);
    names[index].classList.remove('wait');
    if (ticket !== order) return;
    if (!record) {
      note.textContent = 'Ритм не загрузился. Проверьте интернет и нажмите ещё раз.';
      return;
    }
    // Близкие по темпу стили сводятся: новый подстраивается под темп и долю того, что уже звучит
    const other = decks[1 - side], lead = [other, decks[side]].find(deck => deck.loop && !deck.braking && deck.rate > 0);
    let rate = 1, place = 0, glide = .35; // glide: секунд на переезд кроссфейдера
    if (lead) {
      const near = beats[lead.index].tempo * lead.rate / beats[index].tempo;
      if (near > .88 && near < 1.14) {
        rate = near;
        place = (lead.position / barLength(lead.index) % 1) * barLength(index);
        glide = barLength(index) / rate;
      } else glide = .9;
    }
    decks[side].braking = false;
    decks[side].load(record, index, rate, place);
    decks[side].speed = rate;
    main = mixTo = side;
    mixSpeed = 1 / glide;
    if (!other.loop) mix = side;
    note.innerHTML = hint;
    show();
    run();
  }

  // Пластинка тормозит, а не обрывается
  function brake(side) {
    order += 1;
    decks[side].braking = true;
  }

  function stop() {
    decks.forEach((deck, side) => { if (deck.loop) brake(side); });
  }

  function show() {
    const now = active();
    if (!now) live.style.removeProperty('--level');
    names.forEach((name, index) => name.setAttribute('aria-pressed', String(now?.index === index)));
    player.classList.toggle('on', Boolean(now));
    player.inert = !now;
    if (now) {
      player.querySelector('a span').textContent = beats[now.index].name;
      player.style.setProperty('--light', beats[now.index].color);
    }
  }

  // Рука на пульте
  const at = event => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const target = event => pult && open > .8 ? pult.hit(...at(event)) : null;
  const turning = goal => goal?.kind === 'jog' && decks[goal.side]?.loop && !decks[goal.side].braking;

  // Пока диск стоит, по нему можно листать страницу. Когда крутится, палец крутит его
  canvas.addEventListener('touchstart', event => {
    const goal = target(event.touches[0]);
    if (event.cancelable && (turning(goal) || goal?.kind === 'cross')) event.preventDefault();
  }, { passive: false });

  canvas.addEventListener('pointerdown', event => {
    if (event.button) return;
    const goal = target(event);
    if (!goal) return;
    held = { ...goal, moved: 0, x: event.clientX, y: event.clientY };
    if (turning(goal)) {
      Object.assign(held, { live: true, angle: pult.turnAt(...at(event), goal.side), time: event.timeStamp, speed: 0, stamp: 0 });
      decks[goal.side].turn(0);
    }
    if (goal.kind === 'cross') slip(event);
    if (goal.kind !== 'pad' || event.pointerType === 'mouse') canvas.setPointerCapture(event.pointerId);
    run();
  });

  function slip(event) {
    mix = mixTo = pult.crossAt(...at(event));
    const side = Math.round(mix);
    if (decks[side]?.loop && side !== main) { main = side; show(); }
  }

  canvas.addEventListener('pointermove', event => {
    const box = canvas.getBoundingClientRect();
    if (event.pointerType === 'mouse') {
      sway.toX = (event.clientX - box.left) / box.width * 2 - 1;
      sway.toY = (event.clientY - box.top) / box.height * 2 - 1;
    }
    if (held) held.moved = Math.max(held.moved, Math.hypot(event.clientX - held.x, event.clientY - held.y));
    if (held?.kind === 'cross') return slip(event);
    if (held?.live) {
      const next = pult.turnAt(...at(event), held.side);
      const step = Math.atan2(Math.sin(next - held.angle), Math.cos(next - held.angle));
      const passed = Math.max(4, event.timeStamp - held.time) / 1000;
      const speed = step / (Math.PI * 2) * barLength(decks[held.side].index) / passed; // оборот руки равен такту
      Object.assign(held, { angle: next, time: event.timeStamp, stamp: performance.now(), speed: held.speed + (clamp(speed, -6, 6) - held.speed) * .6 });
      decks[held.side].turn(held.speed);
      return;
    }
    if (event.pointerType !== 'mouse') return;
    const goal = target(event);
    hover = goal?.kind === 'pad' ? goal.side * 8 + goal.index : -1;
    names.forEach((name, index) => name.classList.toggle('near', goal?.kind === 'pad' && goal.index === index));
    canvas.style.cursor = !goal ? '' : goal.kind === 'jog' && turning(goal) ? 'grab' : goal.kind === 'cross' ? 'ew-resize' : 'pointer';
  });

  const drop = event => {
    if (!held) return;
    const { kind, side, index, live, moved } = held;
    held = null;
    if (live) decks[side].turn(decks[side].speed);
    if (event.type === 'pointercancel' || moved > 8) return;
    if (kind === 'pad') press(index, side);
    if (kind === 'jog' || kind === 'play') toggle(side);
    if (kind === 'cue' && decks[side]?.loop) decks[side].load(decks[side].loop, decks[side].index, decks[side].speed, 0); // с начала
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => { hover = -1; sway.toX = sway.toY = 0; names.forEach(name => name.classList.remove('near')); });

  // Что слышно, то и видно
  const wave = new Float32Array(1024), spectrum = new Uint8Array(512), bands = new Float32Array(8);
  let bass = 0, usual = 0;

  const loudness = deck => {
    if (!deck.loop) return 0;
    deck.analyser.getFloatTimeDomainData(wave);
    let sum = 0;
    for (const value of wave) sum += value * value;
    return Math.min(1, Math.sqrt(sum / wave.length) * 4);
  };

  const listen = lead => {
    spectrum.fill(0);
    if (lead) lead.analyser.getByteFrequencyData(spectrum);
    for (let i = 0; i < 8; i++) {
      const from = Math.floor(1.9 ** i) + i * 2, to = from + 2 + i * 6;
      let sum = 0;
      for (let n = from; n < to; n++) sum += spectrum[Math.min(n, 511)];
      bands[i] = sum / (to - from) / 255;
    }
    const low = (spectrum[1] + spectrum[2] + spectrum[3]) / 765;
    usual += (low - usual) * .06;
    const hit = lead && low > bass + .02 && low > usual * 1.04 ? clamp((low - usual) * 5) : 0; // удар бочки
    bass = low;
    return hit;
  };

  // Новый гребень волны: бас в середине, высокие по краям
  const crest = (line, time) => {
    const lead = active(), last = line.length - 1;
    let power = 0;
    for (let i = 0; i <= last; i++) {
      const x = i / last * 2 - 1, hill = Math.exp(-x * x * 4.2);
      const rest = (Math.sin(i * .5 + time * 1.1) + Math.sin(i * .21 - time * .7) * 1.4 + Math.sin(i * 1.2 + time * 1.9) * .5 + 2.4) * .075;
      const bin = 2 + Math.floor(Math.pow(Math.abs(x), 1.5) * 170) + (i % 2);
      const loud = lead ? Math.pow(spectrum[bin] / 255, 1.7) * (.85 + Math.abs(x) * 1.1) : 0;
      line[i] = hill * (loud * 1.15 + rest * (lead ? .35 : 1));
      power += loud / last;
    }
    // Острые зубцы сглаживаются, чтобы гребень читался как волна
    for (let i = 1, left = line[0]; i < last; i++) [left, line[i]] = [line[i], (left + line[i] * 2 + line[i + 1]) / 4];
    return Math.min(1, power * 2.4);
  };

  const sound = dt => {
    if (mix !== mixTo) {
      const step = mixSpeed * dt;
      mix = Math.abs(mixTo - mix) <= step ? mixTo : mix + Math.sign(mixTo - mix) * step;
    }
    decks.forEach((deck, side) => {
      const own = side ? mix : 1 - mix;
      deck.share = Math.sin(own * Math.PI / 2);
      deck.bass = clamp((own - .3) / .4); // басы меняются местами в середине перехода
      deck.gain.gain.setTargetAtTime(deck.share, audio.currentTime, .01);
      deck.low.gain.setTargetAtTime((deck.bass - 1) * 26, audio.currentTime, .02);
      if (!deck.braking || !deck.loop) return;
      const rate = Math.max(0, deck.rate) - dt * 2.2;
      if (rate > .05) return deck.turn(rate);
      deck.eject();
      deck.braking = false;
      if (!active() && decks[1 - side].loop) {
        main = mixTo = 1 - side;
        mixSpeed = 4;
      }
      show();
    });
    // Рука замерла на диске: звук стоит
    if (held?.live && held.speed && performance.now() - held.stamp > 60) {
      held.speed = 0;
      decks[held.side].turn(0);
    }
  };

  const rest = [0, 0]; // где остановились диски
  const view = side => {
    const deck = decks[side];
    if (!deck?.loop) return { live: false, turn: rest[side], level: 0, share: 0, volume: .3, bass: 1, beat: 0, place: 0 };
    const bars = deck.position / barLength(deck.index), { name, color, tempo } = beats[deck.index];
    rest[side] = bars;
    return {
      live: true, index: deck.index, name, color, tempo: Math.round(tempo * deck.speed), shape: deck.loop.shape,
      turn: bars, beat: bars * 4 % 1, place: deck.position / deck.length, level: loudness(deck), share: deck.share, volume: 1, bass: deck.bass
    };
  };

  // Доля пути: 0 пульт только показался снизу, 1 экран занял своё место и пульт повернулся к зрителю
  const path = () => calm.matches ? 1 : clamp((innerHeight * .9 - section.getBoundingClientRect().top) / (innerHeight * .82));

  function tick(stamp) {
    const passed = stamp - before, dt = clamp(passed / 1000, .001, .05);
    before = stamp;
    if (decks.length) sound(dt);
    if (seen && pult) {
      const goal = path();
      open = open === null || calm.matches ? goal : Math.abs(goal - open) < .0005 ? goal : open + (goal - open) * (1 - Math.exp(-dt * 7));
      sway.x += (sway.toX - sway.x) * (1 - Math.exp(-dt * 4));
      sway.y += (sway.toY - sway.y) * (1 - Math.exp(-dt * 4));
      const kick = listen(active()), sides = [view(0), view(1)];
      pult.draw({ dt, open, lead: main, decks: sides, mix, kick, sway, hover, held: held?.kind === 'pad' ? held.side * 8 + held.index : -1, calm: calm.matches, band: i => bands[i], row: crest });
      player.style.setProperty('--level', Math.max(sides[0].level, sides[1].level).toFixed(2));
      // Слабому телефону картинка чуть мягче, зато без рывков
      slow = passed > 30 && passed < 400 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40) slow = pult.soften() ? 0 : -1e9;
    } else if (active()) {
      const level = loudness(active()).toFixed(2);
      player.style.setProperty('--level', level);
      live.style.setProperty('--level', level);
    }
    const busy = decks.some(deck => deck.loop) || (seen && pult && !calm.matches);
    frame = busy ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    if (frame) return;
    before = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const fit = () => {
    if (!pult) return;
    const box = pin.getBoundingClientRect(), place = desk.getBoundingClientRect();
    pin.style.setProperty('--top', place.top - box.top + 'px');
    pult.fit(box.width, box.height, { x: place.left - box.left, y: place.top - box.top, width: place.width, height: place.height });
    run();
  };

  // Пульт и ритмы скачиваются заранее, когда до экрана остаётся меньше полутора высот
  const nearby = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting) return;
    nearby.disconnect();
    if (!navigator.connection?.saveData) beats.forEach(beat => fetch('assets/beats/' + beat.file + '.mp3').then(answer => answer.arrayBuffer()).catch(() => {}));
    try {
      if (!window.THREE) await new Promise((done, fail) => {
        const script = document.createElement('script');
        script.src = 'assets/three.min.js';
        script.onload = done;
        script.onerror = fail;
        document.head.append(script);
      });
      await document.fonts.load('500 40px Unbounded', 'Aя1').catch(() => {});
      pult = await buildPult(canvas);
      new ResizeObserver(fit).observe(desk);
      fit();
      section.classList.add('ready');
    } catch (error) {
      section.classList.add('flat'); // без трёхмерной графики остаётся снимок, стили играют из списка
    }
  }, { rootMargin: '150% 0px' });
  nearby.observe(section);

  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    player.classList.toggle('away', !seen);
    if (seen) run();
  }).observe(section);

  player.querySelector('button').onclick = stop;

  // Клавиши 1–8, пока пульт на экране
  document.addEventListener('keydown', event => {
    if (!seen || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.matches('input, textarea')) return;
    const index = Number(event.key) - 1;
    if (beats[index]) choose(index);
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !audio) return;
    order += 1;
    decks.forEach(deck => { deck.eject(); deck.braking = false; });
    show();
  });
}
