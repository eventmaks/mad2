'use strict';

// Трёхмерный пульт. Верх и детали взяты со снимка контроллера сверху, объём собран в коде.
// buildPult(canvas) отдаёт { draw, hit, turnAt, fit }: сам пульт ничего не играет, music.js каждый кадр говорит ему, что показать
// Координаты деталей в пикселях исходного снимка (1641 × 912).
const PARTS = {
  deckOffset: 1065, // правая дека повторяет левую со сдвигом
  jogs: [[287, 416.5], [1352, 416.5]],
  channels: [697, 779, 861, 943],
  meters: [[661, 171, 667, 326], [743, 171, 749, 326], [825, 171, 831, 326], [907, 171, 913, 326], [1008, 171, 1015, 326], [1045, 171, 1051, 326]],
  deckRound: [["btn", 47, 133, 20.5], ["btn", 105, 133, 20.5], ["btn", 163, 133, 20.5], ["small", 342, 71, 10.5], ["small", 390, 71, 10.5], ["small", 342, 133, 10.5], ["small", 390, 133, 10.5], ["small", 438, 133, 12.5], ["encoder", 510, 71, 29], ["btn", 47, 265, 18], ["knob", 526, 265, 17], ["small", 464, 736, 13], ["big", 77, 730, 40.5], ["big", 77, 835, 40.5]],
  deckRect: [["key", 25, 63, 70, 80], ["key", 83, 63, 128, 80], ["key", 141, 63, 186, 80], ["key", 471, 124, 507, 141], ["key", 514, 124, 549, 141], ["key", 25, 186, 83, 203], ["key", 471, 186, 506, 203], ["key", 515, 186, 549, 203], ["key", 37, 579, 71, 595], ["key", 47, 637, 71, 661], ["key", 83, 637, 107, 661], ["key", 147, 696, 190, 712], ["key", 202, 696, 245, 712], ["key", 258, 696, 300, 712], ["key", 313, 696, 356, 712], ["key", 369, 696, 392, 712], ["key", 402, 696, 425, 712], ["key", 449, 655, 480, 674], ["key", 449, 798, 480, 818], ["fader", 496, 712, 537, 757]],
  pads: [[148, 741, 209, 802], [221, 741, 282, 802], [294, 741, 354, 802], [367, 741, 427, 802], [148, 814, 209, 875], [221, 814, 282, 875], [294, 814, 354, 875], [367, 814, 427, 875]],
  mixerRound: [["knob", 610, 128, 15.5], ["knob", 610, 181, 15.5], ["knob", 610, 232, 15.5], ["knob", 610, 284, 15.5], ["knob", 1029, 72, 18], ["knob", 1029, 130, 18], ["knob", 610, 588, 17.5], ["knob", 610, 695, 18], ["knob", 610, 767, 18], ["knob", 1029, 645, 18], ["knob", 1029, 716, 18], ["knob", 1029, 788, 18], ["btn", 1029, 857, 23]],
  mixerRect: [["key", 581, 392, 604, 408], ["key", 617, 392, 640, 408], ["key", 581, 430, 604, 446], ["key", 617, 430, 640, 446], ["key", 581, 468, 604, 484], ["key", 617, 468, 640, 484], ["key", 1008, 344, 1050, 360], ["key", 589, 518, 632, 534], ["key", 1002, 581, 1024, 597], ["key", 1035, 581, 1057, 597], ["fader", 807, 832, 833, 878], ["switch", 607, 342, 628, 354]]
};


async function buildPult(canvas) {
  const T = window.THREE;
  const phone = matchMedia('(max-width: 699px)');
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.setClearColor(0, 0);

  // Геометрия
  const W = 1641, H = 912, U = 100;
  const X = px => (px - W / 2) / U;
  const Z = py => (py - H / 2) / U;

  const circle = (cx, cy, r, segments, lobes = 0) => inset => {
    const points = [];
    for (let i = 0; i < segments; i++) {
      const a = i / segments * Math.PI * 2;
      const wave = lobes ? 1 - 0.035 * (0.5 + 0.5 * Math.cos(a * lobes)) : 1;
      points.push([cx + Math.cos(a) * (r - inset) * wave, cy + Math.sin(a) * (r - inset) * wave]);
    }
    return points;
  };

  const box = (x0, y0, x1, y1, radius, steps = 4) => inset => {
    const r = Math.max(0.4, radius - inset);
    const corners = [[x1 - inset - r, y1 - inset - r, 0], [x0 + inset + r, y1 - inset - r, 1],
      [x0 + inset + r, y0 + inset + r, 2], [x1 - inset - r, y0 + inset + r, 3]];
    return corners.flatMap(([cx, cy, q]) => Array.from({ length: steps + 1 }, (_, i) => {
      const a = (q + i / steps) * Math.PI / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }));
  };

  /* Поднимает контур по профилю [[отступ, высота], …]. Текстура ложится сверху, как на снимке. */
  function loft(outline, profile, { cap = true, center = null, squeeze = 0 } = {}) {
    const position = [], uv = [], index = [];
    const flat = outline(0);
    const mid = center || [
      (Math.min(...flat.map(p => p[0])) + Math.max(...flat.map(p => p[0]))) / 2,
      (Math.min(...flat.map(p => p[1])) + Math.max(...flat.map(p => p[1]))) / 2
    ];
    const put = (px, py, h) => {
      position.push(X(px), h, Z(py));
      const u = px + (mid[0] - px) * squeeze, v = py + (mid[1] - py) * squeeze;
      uv.push(u / W, 1 - v / H);
      return position.length / 3 - 1;
    };
    for (let k = 0; k < profile.length - 1; k++) {
      const low = outline(profile[k][0]).map(p => put(p[0], p[1], profile[k][1]));
      const high = outline(profile[k + 1][0]).map(p => put(p[0], p[1], profile[k + 1][1]));
      const n = low.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        index.push(low[i], high[i], low[j], low[j], high[i], high[j]);
      }
    }
    if (cap) {
      const [inset, h] = profile[profile.length - 1];
      const ring = outline(inset).map(p => put(p[0], p[1], h));
      const c = put(mid[0], mid[1], h);
      ring.forEach((p, i) => index.push(p, c, ring[(i + 1) % ring.length]));
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
  }

  // Материалы
  const picture = async name => {
    const answer = await fetch('assets/pult/' + name + '.webp');
    if (!answer.ok) throw new Error(answer.status);
    const map = new T.Texture(await createImageBitmap(await answer.blob(), { imageOrientation: 'flipY' }));
    map.flipY = false;
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate = true;
    return map;
  };
  const [top, glow, panel, panelGlow] = await Promise.all(['top', 'glow', 'panel', 'panelGlow'].map(picture));

  const printed = (options = {}) => new T.MeshStandardMaterial({
    map: top, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: .9, roughness: .42, metalness: .15, ...options
  });
  const light = (color, options = {}) => new T.MeshBasicMaterial({ color, toneMapped: false, transparent: true, depthWrite: false, ...options });
  const knobMaterial = printed({ roughness: .38 });
  const keyMaterial = printed({ roughness: .35 });
  const shell = new T.MeshStandardMaterial({ color: 0x17171a, roughness: .42, metalness: .35 });
  const dark = new T.MeshStandardMaterial({ color: 0x070708, roughness: .6, metalness: .2 });
  const gold = new T.MeshStandardMaterial({ color: 0xe0aa45, roughness: .22, metalness: 1 });
  const steel = new T.MeshStandardMaterial({ color: 0xc9ccd2, roughness: .25, metalness: 1 });

  // Сборка
  const scene = new T.Scene();
  const rig = new T.Group();       // наклон к зрителю
  const turntable = new T.Group(); // поворот
  scene.add(rig);
  rig.add(turntable);

  const solid = (geometry, material) => {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    turntable.add(mesh);
    return mesh;
  };
  // Деталь, которая крутится или ездит: её начало координат стоит в её центре
  const loose = (geometry, material, cx, cy) => {
    geometry.translate(-X(cx), 0, -Z(cy));
    const mesh = solid(geometry, material);
    mesh.position.set(X(cx), 0, Z(cy));
    return mesh;
  };

  const body = box(6, 21, 1635, 905, 15, 8);
  solid(loft(body, [[5, .0001]]), printed({ map: panel, emissiveMap: panelGlow, roughness: .5, metalness: .2 }));
  solid(loft(body, [[34, -1.12], [14, -1.0], [2, -.92], [2, -.6], [0, -.58], [0, -.09], [1.5, -.03], [5, 0]], { cap: false }), shell);

  const PROFILE = {
    knob: [[0, 0], [0, .05], [1.2, .06], [1.8, .27], [3.4, .31]],
    encoder: [[0, 0], [0, .04], [5, .05], [5.6, .3], [7.4, .34]],
    btn: [[0, 0], [0, .045], [3.6, .05], [3.9, .085], [5, .1]],
    small: [[0, 0], [.4, .05], [1.6, .075]],
    big: [[0, 0], [.4, .07], [2.2, .1], [5.5, .1], [6.2, .082]],
    key: [[0, 0], [.4, .045], [1.6, .065]],
    switch: [[0, 0], [.6, .11], [2, .13]],
    fader: [[2, 0], [0, .05], [.8, .2], [3, .25]],
    pad: [[0, 0], [.5, .07], [2.4, .1], [4.2, .1], [5.4, .088]]
  };
  const round = ([type, x, y, r], off = 0) => {
    const lobes = type === 'knob' ? 12 : type === 'encoder' ? 10 : 0;
    return loft(circle(x + off, y, r, lobes ? 72 : 48, lobes), PROFILE[type], { squeeze: .04 });
  };
  const rect = ([type, x0, y0, x1, y1], off = 0) => loft(box(x0 + off, y0, x1 + off, y1, 3), PROFILE[type], { squeeze: .03 });
  const isKnob = ([type]) => type === 'knob' || type === 'encoder';

  const knobs = [], keys = [], faders = [];
  for (const off of [0, PARTS.deckOffset]) {
    PARTS.deckRound.forEach(part => (isKnob(part) ? knobs : keys).push(round(part, off)));
    PARTS.deckRect.forEach(part => (part[0] === 'fader' ? faders : keys).push(rect(part, off)));
  }
  PARTS.mixerRound.forEach(part => (isKnob(part) ? knobs : keys).push(round(part)));
  PARTS.mixerRect.filter(part => part[0] !== 'fader').forEach(part => keys.push(rect(part)));
  const strips = {}; // каналы 1 и 2: фейдер и ручка баса двигаются сами
  PARTS.channels.forEach((x, i) => {
    const live = i === 1 || i === 2;
    [144, 211, 280, 350].forEach((y, n) => {
      const part = round(['knob', x, y, 18]);
      if (live && n === 3) (strips[i - 1] ??= {}).bass = loose(part, knobMaterial, x, y);
      else knobs.push(part);
    });
    knobs.push(round(['knob', x, 438, 16.5]));
    const fader = rect(['fader', x - 23, 645, x + 23, 664]);
    if (live) (strips[i - 1] ??= {}).fader = loose(fader, knobMaterial, x, 654.5);
    else faders.push(fader);
    keys.push(rect(['key', x - 21, 518, x + 22, 534]), rect(['switch', x - 19, 87, x + 3, 102]), rect(['switch', x - 6, 763, x + 6, 778]));
  });
  solid(T.mergeGeometries(knobs), knobMaterial);
  solid(T.mergeGeometries(keys), keyMaterial);
  solid(T.mergeGeometries(faders), knobMaterial);
  const cross = loose(rect(['fader', 807, 832, 833, 878]), knobMaterial, 820, 855);

  // Мягкие пятна света рисуются один раз
  const spot = (size, paint) => {
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = size;
    paint(sheet.getContext('2d'), size);
    return new T.CanvasTexture(sheet);
  };
  const fade = (pen, size, stops) => {
    const mix = pen.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([at, alpha]) => mix.addColorStop(at, `rgba(255, 255, 255, ${alpha})`));
    pen.fillStyle = mix;
    pen.fillRect(0, 0, size, size);
  };
  const softMap = spot(128, (pen, size) => fade(pen, size, [[0, .9], [.25, .5], [.55, .14], [1, 0]]));
  const haloMap = spot(256, (pen, size) => fade(pen, size, [[.56, 0], [.7, .12], [.765, .75], [.8, .32], [.9, .07], [1, 0]]));
  const flat = (width, depth, material) => {
    const geometry = new T.PlaneGeometry(width, depth);
    geometry.rotateX(-Math.PI / 2);
    return new T.Mesh(geometry, material);
  };
  const add = { blending: 2 }; // сложение света

  // Пэды
  const pads = [];
  for (const off of [0, PARTS.deckOffset]) {
    PARTS.pads.forEach(([x0, y0, x1, y1], i) => {
      const cx = (x0 + x1) / 2 + off, cy = (y0 + y1) / 2;
      const color = new T.Color(beats[i].color);
      const mesh = loose(loft(box(x0 + off, y0, x1 + off, y1, 4), PROFILE.pad, { squeeze: .02 }), printed({ roughness: .55 }), cx, cy);
      const lamp = flat(.5, .5, light(color));
      lamp.position.y = .104;
      const bloom = flat(2.1, 2.1, light(color, { ...add, map: softMap, depthTest: false }));
      bloom.position.y = .12;
      mesh.add(lamp, bloom);
      pads.push({ mesh, lamp, bloom, fire: 0, press: 0 });
    });
  }

  // Диски: обод и пластина крутятся, кольцо света и экран стоят
  const jogs = PARTS.jogs.map(([cx, cy], side) => {
    const at = { center: [cx, cy] };
    solid(loft(circle(cx, cy, 244, 128), [[0, 0], [1, .07], [4, .1], [11, .09], [13, .05]], { ...at, cap: false }), printed({ roughness: .4 }));
    const ring = loose(loft(circle(cx, cy, 231, 128), [[0, 0], [0, .2], [4, .28], [30, .33], [37, .33], [39, .27]], { ...at, cap: false }), printed({ roughness: .5 }), cx, cy);
    const plate = loose(loft(circle(cx, cy, 193, 128), [[0, .1], [0, .28], [6, .29]], at), printed({ roughness: .3, metalness: .4, emissiveIntensity: 0 }), cx, cy);
    const markColor = light(0xffffff);
    const mark = new T.Mesh(new T.PlaneGeometry(.045, .62), markColor); // метка, по ней видно вращение
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0, .296, -1.42);
    plate.add(mark);
    const well = loose(loft(circle(cx, cy, 91, 64), [[0, .2], [0, .3], [2.5, .312]]), dark, cx, cy);
    const led = new T.Mesh(new T.TorusGeometry(1.93, .028, 10, 160), light(0xcda5da));
    led.rotation.x = Math.PI / 2;
    led.position.y = .3;
    const halo = flat(5.05, 5.05, light(0xcda5da, { ...add, map: haloMap }));
    halo.position.y = .345;
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = 512;
    const map = new T.CanvasTexture(sheet);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    const screen = flat(1.76, 1.76, light(0xffffff, { map }));
    screen.position.y = .318;
    well.add(led, halo, screen);
    return { ring, plate, mark, led, halo, sheet, map, cx, cy, shown: '' };
  });

  // Большие кнопки CUE и PLAY подсвечены снимком, у играющей стороны PLAY вспыхивает
  const plays = [0, PARTS.deckOffset].map(off => {
    const bloom = flat(1.7, 1.7, light(0x54ff6a, { ...add, map: softMap, depthTest: false }));
    bloom.position.set(X(77 + off), .12, Z(835));
    turntable.add(bloom);
    return bloom;
  });

  // Столбики громкости: тёмная шторка закрывает верх шкалы
  const shades = PARTS.meters.map(([x0, y0, x1, y1], i) => {
    const geometry = new T.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, .5);
    const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color: 0x0c0c0d, transparent: true, opacity: .9 }));
    mesh.position.set(X((x0 + x1) / 2), .006, Z(y0));
    mesh.scale.set((x1 - x0 + 2) / U, 1, 1);
    turntable.add(mesh);
    return { mesh, height: (y1 - y0) / U, side: [-1, 0, 1, -1, 2, 2][i], level: 0 };
  });

  // Задняя стенка: разъёмы
  const jack = (px, y, radius, length, material, segments = 28) => {
    const geometry = new T.CylinderGeometry(radius, radius, length, segments);
    geometry.rotateX(Math.PI / 2);
    geometry.translate(X(px), y, Z(21) - length / 2 + 0.02);
    return solid(geometry, material);
  };
  const ringAt = (px, y, radius, color) => {
    const geometry = new T.TorusGeometry(radius, 0.02, 10, 32);
    geometry.translate(X(px), y, Z(21) - 0.02);
    solid(geometry, new T.MeshStandardMaterial({ color, roughness: 0.4 }));
  };
  [691, 723, 766, 798, 841, 874, 916, 948].forEach((x, i) => {
    jack(x, -0.34, 0.085, 0.16, gold);
    jack(x, -0.34, 0.04, 0.17, dark);
    ringAt(x, -0.34, 0.125, i % 2 ? 0xb3202a : 0xd8d8d8);
  });
  jack(1024, -0.34, 0.1, 0.24, steel);
  [[1180, gold], [1212, gold]].forEach(([x, m]) => { jack(x, -0.34, 0.085, 0.16, m); jack(x, -0.34, 0.04, 0.17, dark); ringAt(x, -0.34, 0.125, x > 1190 ? 0xb3202a : 0xd8d8d8); });
  [287, 345, 1100, 1140, 1290, 1345].forEach(x => { ringAt(x, -0.4, 0.2, 0x3a3a3e); jack(x, -0.4, 0.17, 0.03, dark); });
  [1290, 1345].forEach(x => [[0, 0.08], [-0.07, -0.05], [0.07, -0.05]].forEach(([dx, dy]) => jack(x + dx * U, -0.4 + dy, 0.02, 0.05, steel, 12)));
  [[170, 210], [225, 245]].forEach(([a, b]) => {
    const geometry = new T.BoxGeometry((b - a) / U, 0.17, 0.05);
    geometry.translate(X((a + b) / 2), -0.36, Z(21));
    solid(geometry, steel);
  });
  [110, 610, 1531].forEach(x => jack(x, -0.36, 0.07, 0.03, dark));

  // Рельеф: звук уходит волнами от задней стенки пульта вдаль. Ряд 0 ближний и самый свежий
  const ROWS = 40, DOTS = 96, STEP = .3;
  const rows = Array.from({ length: ROWS }, () => ({ line: new Float32Array(DOTS), color: new T.Color(0xcda5da), power: 0 }));
  const field = new T.Group();
  field.position.set(0, -.75, Z(21) - .5);
  field.rotation.x = -.42;
  turntable.add(field);
  const linePlace = new Float32Array(ROWS * DOTS * 6), lineColor = new Float32Array(ROWS * DOTS * 8), wallPlace = new Float32Array(ROWS * DOTS * 6);
  const quads = [];
  for (let r = ROWS - 1; r >= 0; r--) for (let i = 0; i < DOTS - 1; i++) {
    const a = (r * DOTS + i) * 2;
    quads.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const strip = (place, material, color) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(place, 3));
    if (color) geometry.setAttribute('color', new T.BufferAttribute(color, 4));
    geometry.setIndex(quads);
    const mesh = new T.Mesh(geometry, material);
    mesh.frustumCulled = false;
    field.add(mesh);
    return mesh;
  };
  // Невидимые стенки под линиями: ближние гребни закрывают дальние, а фон страницы остаётся виден
  const walls = strip(wallPlace, new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide }));
  walls.renderOrder = 1;
  const lines = strip(linePlace, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: T.DoubleSide }), lineColor);
  lines.renderOrder = 2;

  const relief = (slide, glowing) => {
    rows.forEach((row, r) => {
      const far = (r + slide) / ROWS, z = -(r + slide) * STEP, half = 8.6 + far * 5;
      const thick = .034 + far * .05, tall = 2.1 * (1 - far * .55);
      const alpha = Math.min(1, (r + slide) * .7) * Math.pow(1 - far, 1.7) * (.5 + Math.min(.5, row.power * 1.3)) * glowing;
      for (let i = 0; i < DOTS; i++) {
        const v = r * DOTS + i, x = (i / (DOTS - 1) * 2 - 1) * half, y = row.line[i] * tall;
        const before = row.line[Math.max(0, i - 1)] * tall, after = row.line[Math.min(DOTS - 1, i + 1)] * tall;
        const run = half * 4 / (DOTS - 1), rise = after - before, long = Math.hypot(run, rise);
        const nx = -rise / long * thick, ny = run / long * thick, edge = 1 - Math.pow(Math.abs(i / (DOTS - 1) * 2 - 1), 3);
        linePlace.set([x - nx, y - ny, z, x + nx, y + ny, z], v * 6);
        wallPlace.set([x, y - ny * 1.2, z - .01, x, -1.2, z - .01], v * 6);
        const { r: red, g, b } = row.color;
        lineColor.set([red, g, b, alpha * edge, red, g, b, alpha * edge], v * 8);
      }
    });
    lines.geometry.attributes.position.needsUpdate = lines.geometry.attributes.color.needsUpdate = walls.geometry.attributes.position.needsUpdate = true;
  };

  // Свет
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new T.RoomEnvironment(), .03).texture;
  scene.environmentIntensity = .5;
  const key = new T.DirectionalLight(0xfff4ff, 2.1);
  key.position.set(-6, 13, 6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone.matches ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 2, far: 34 });
  key.shadow.bias = -.0004;
  key.shadow.normalBias = .02;
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new T.DirectionalLight(0xcda5da, 3);
  rim.position.set(5, 5, -10);
  scene.add(rim);
  const camera = new T.PerspectiveCamera(26, 1, 1, 120);

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, t) => a + (b - a) * t;

  // Экран диска: название, темп, форма звука и круг из шестнадцати долей
  const face = (jog, deck) => {
    const pen = jog.sheet.getContext('2d'), c = 256;
    pen.clearRect(0, 0, 512, 512);
    pen.fillStyle = '#08060a';
    pen.beginPath(); pen.arc(c, c, 254, 0, 7); pen.fill();
    pen.textAlign = 'center';
    pen.textBaseline = 'alphabetic';
    if (!deck.live) {
      pen.strokeStyle = '#cda5da';
      pen.lineWidth = 12;
      pen.save();
      pen.translate(c - 345 * .52, c - 26);
      pen.scale(.52, .52);
      pen.stroke(name);
      pen.restore();
    } else {
      for (let i = 0; i < 16; i++) {
        const from = -Math.PI / 2 + i * Math.PI / 8 + .035;
        pen.strokeStyle = i <= deck.place * 16 ? deck.color : '#3b3040';
        pen.lineWidth = 14;
        pen.beginPath(); pen.arc(c, c, 236, from, from + Math.PI / 8 - .07); pen.stroke();
      }
      pen.fillStyle = '#f3ecf4';
      pen.font = '500 104px Unbounded, Arial, sans-serif';
      pen.fillText(deck.tempo, c, 214);
      pen.fillStyle = deck.color;
      pen.font = '500 40px Unbounded, Arial, sans-serif';
      pen.fillText(deck.name, c, 404, 330);
      const bars = 44, wide = 400 / bars; // звук бежит через отметку в середине
      for (let i = 0; i < bars; i++) {
        const at = deck.place + (i - bars / 2) / bars * .25, tall = 6 + 92 * deck.shape[Math.floor((at - Math.floor(at)) * deck.shape.length) % deck.shape.length];
        pen.fillStyle = i < bars / 2 ? '#6f5b78' : deck.color;
        pen.fillRect(c - 200 + i * wide, 296 - tall / 2, wide - 3, tall);
      }
      pen.fillStyle = '#fff';
      pen.fillRect(c - 2, 238, 4, 116);
    }
    jog.map.needsUpdate = true;
  };
  const name = new Path2D(document.querySelector('#name g') ? [...document.querySelectorAll('#name path')].map(path => path.getAttribute('d')).join('') : '');

  let desk = { x: 0, y: 0, width: 1, height: 1 }, size = { width: 1, height: 1 }, sharp = 2, look = 0, clock = 0, slide = 0, kick = 0;

  // desk: место на экране, куда должен встать пульт. Холст больше: на нём ещё волны
  const fit = (width, height, place) => {
    size = { width, height };
    desk = place;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, sharp));
    renderer.setSize(width, height, false);
    const half = Math.tan(camera.fov * Math.PI / 360);
    const wide = phone.matches ? 6 : 17.2, tall = phone.matches ? 8.5 : 8.3;
    const distance = Math.max(wide * height / place.width, tall * height / place.height) / (2 * half) + (phone.matches ? .4 : 2);
    camera.position.set(0, 0, distance);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, width / 2 - (place.x + place.width / 2), height / 2 - (place.y + place.height / 2), width, height);
    camera.updateProjectionMatrix();
  };

  const lilac = new T.Color(0xcda5da), shade = new T.Color();

  /* now: { dt, open, lead, decks: [{ live, turn, level, share, place, beat, index, name, tempo, color, shape }], mix, kick, row(), hover, sway, calm } */
  const draw = now => {
    const { dt, open, decks, calm } = now;
    clock += dt;
    kick = Math.max(now.kick, kick - dt * 4);

    // Поза: целый пульт поднимается и поворачивается к зрителю
    const close = smooth(0, 1, open), still = calm ? 0 : 1;
    turntable.rotation.y = mix(-.5, 0, close) + now.sway.x * .07 * close * still;
    rig.rotation.x = mix(.42, phone.matches ? 1.0 : .86, close) + now.sway.y * .05 * close * still;
    rig.position.y = mix(-1.1, 0, close) + (still * Math.sin(clock * .9) * .04) + kick * .035 * still;
    const aim = phone.matches ? -X(PARTS.jogs[now.lead][0]) : 0;
    look = calm ? aim : mix(look, aim, 1 - Math.exp(-dt * 5));
    turntable.position.x = look * close;
    rig.scale.setScalar(mix(.84, 1, close));

    jogs.forEach((jog, side) => {
      const deck = decks[side];
      jog.ring.rotation.y = jog.plate.rotation.y = -deck.turn * Math.PI * 2 - (1 - close) * 5;
      shade.set(deck.live ? deck.color : 0xcda5da);
      const beat = Math.pow(1 - deck.beat, 1.8);
      jog.led.material.color.copy(shade);
      jog.led.material.opacity = deck.live ? .55 + .45 * beat : .28;
      jog.halo.material.color.copy(shade);
      jog.halo.material.opacity = deck.live ? (.2 + .8 * beat) * (.35 + .65 * deck.share) : .07;
      jog.mark.material.opacity = deck.live ? .95 : .35;
      const key = deck.live ? [deck.name, Math.floor(deck.place * 352), deck.tempo].join() : 'off';
      if (jog.shown !== key) { face(jog, deck); jog.shown = key; }
      plays[side].material.opacity = deck.live ? .25 + .6 * beat : .06;
    });

    pads.forEach((pad, n) => {
      const side = n >> 3, i = n % 8, deck = decks[side], on = deck.live && deck.index === i;
      const over = now.hover === n;
      const idle = decks.some(one => one.live) || calm ? 0 : Math.pow(Math.max(0, Math.sin(clock * 2.2 - (i % 4) * .55 - (i >> 2) * .5 - side * 2.2)), 6);
      const want = on ? (.5 + .5 * Math.pow(1 - deck.beat, 1.6)) * (.35 + .65 * deck.share) : over ? .45 : deck.live ? Math.max(0, now.band(i) - .3) * .5 : idle * .32;
      pad.fire = want > pad.fire ? mix(pad.fire, want, 1 - Math.exp(-dt * 40)) : mix(pad.fire, want, 1 - Math.exp(-dt * 9));
      pad.press = mix(pad.press, now.held === n ? 1 : 0, 1 - Math.exp(-dt * 26));
      pad.mesh.position.y = -.055 * pad.press;
      pad.lamp.material.opacity = pad.fire * .92;
      pad.bloom.material.opacity = pad.fire * (on ? .9 : .5);
      pad.mesh.material.emissiveIntensity = .8 + pad.fire * 1.4;
    });

    // Кроссфейдер, фейдеры каналов и ручки баса едут вместе со звуком
    const x = X(820 + (now.mix - .5) * 92);
    if (Math.abs(cross.position.x - x) > .001) renderer.shadowMap.needsUpdate = true;
    cross.position.x = x;
    decks.forEach((deck, side) => {
      const { bass, fader } = strips[side], z = Z(700 - deck.volume * 88);
      if (Math.abs(fader.position.z - z) > .004) { fader.position.z = mix(fader.position.z, z, 1 - Math.exp(-dt * 10)); renderer.shadowMap.needsUpdate = true; }
      bass.rotation.y = (1 - deck.bass) * 2.3;
    });
    shades.forEach(shutter => {
      const level = shutter.side < 0 ? 0 : shutter.side === 2 ? Math.max(decks[0].level, decks[1].level) : decks[shutter.side].level;
      shutter.level = Math.max(level, shutter.level - dt * 2.2);
      shutter.mesh.scale.z = Math.max(.001, shutter.height * (1 - clamp(shutter.level)));
    });

    slide += dt * 26;
    while (slide >= 1) {
      slide -= 1;
      const row = rows.pop();
      row.power = now.row(row.line, clock);
      row.color.copy(lilac);
      if (decks[now.lead].live) row.color.lerp(shade.set(decks[now.lead].color), .75);
      rows.unshift(row);
    }
    relief(slide, smooth(.2, 1, open));
    rim.intensity = 2.4 + kick * 3.5;
    renderer.render(scene, camera);
  };

  // Точка экрана в пикселях снимка: пересекает взгляд с плоскостью верхней панели
  const ray = [new T.Vector3(), new T.Vector3()];
  const spotAt = (x, y, height) => {
    camera.updateMatrixWorld();
    turntable.updateWorldMatrix(true, false);
    const back = turntable.matrixWorld.clone().invert();
    ray[0].copy(camera.position).applyMatrix4(back);
    ray[1].set(x / size.width * 2 - 1, 1 - y / size.height * 2, .5).unproject(camera).applyMatrix4(back).sub(ray[0]);
    const t = (height - ray[0].y) / ray[1].y;
    return [(ray[0].x + ray[1].x * t) * U + W / 2, (ray[0].z + ray[1].z * t) * U + H / 2];
  };
  const hit = (x, y) => {
    const [jx, jy] = spotAt(x, y, .3);
    const jog = PARTS.jogs.findIndex(([cx, cy]) => Math.hypot(jx - cx, jy - cy) < 232);
    if (jog >= 0) return { kind: 'jog', side: jog };
    const [px, py] = spotAt(x, y, .1);
    for (const side of [0, 1]) {
      const sx = px - side * PARTS.deckOffset;
      const pad = PARTS.pads.findIndex(([x0, y0, x1, y1]) => sx > x0 - 6 && sx < x1 + 6 && py > y0 - 6 && py < y1 + 6);
      if (pad >= 0) return { kind: 'pad', side, index: pad };
      if (Math.hypot(sx - 77, py - 835) < 42) return { kind: 'play', side };
      if (Math.hypot(sx - 77, py - 730) < 42) return { kind: 'cue', side };
    }
    if (px > 745 && px < 895 && py > 822 && py < 888) return { kind: 'cross' };
    return null;
  };
  const turnAt = (x, y, side) => { const [px, py] = spotAt(x, y, .3); return Math.atan2(py - PARTS.jogs[side][1], px - PARTS.jogs[side][0]); };
  const crossAt = (x, y) => clamp((spotAt(x, y, .2)[0] - 774) / 92);
  const soften = () => { if (sharp <= 1) return false; sharp = Math.max(1, sharp - .5); fit(size.width, size.height, desk); return true; };

  return { draw, hit, turnAt, crossAt, fit, soften };
}
