'use strict';

// Первый экран: дым и лучи. Главный луч идёт за курсором, без курсора ходит сам.
// Свет ложится поверх главного фото, когда оно появится
{
  const scene = document.querySelector('.scene');
  const canvas = scene.querySelector('canvas');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const vertex = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }';
  const fragment = `
    precision highp float;
    uniform vec2 size, spot;
    uniform float time, start, plain;               // plain = 0, когда под светом лежит фото

    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
    }
    float haze(vec2 p) { return noise(p) * .55 + noise(p * 2.1 + 7.) * .3 + noise(p * 4.3 + 3.) * .15; }

    // Луч из точки from в точку to
    float beam(vec2 p, vec2 from, vec2 to, float width) {
      vec2 way = to - from; float reach = length(way); way /= reach;
      vec2 d = p - from; float along = dot(d, way), across = abs(d.x * way.y - d.y * way.x);
      float wide = max(.001, width * along / reach);
      return (1. - smoothstep(0., wide, across)) * (1. - smoothstep(reach * .4, reach * 1.5, along)) * step(0., along);
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / size;
      float ratio = size.x / size.y;
      vec2 p = vec2(uv.x * ratio, uv.y), s = vec2(spot.x * ratio, spot.y);
      float fog = haze(p * 2.2 + vec2(time * .05, -time * .03)), thin = haze(p * 5. - vec2(time * .04, 0.));
      float dust = .35 + fog * .55 + thin * .35;
      vec3 color = vec3(.10, .045, .16) * fog * (.5 + uv.y);
      color += vec3(.80, .62, .98) * beam(p, vec2(s.x * .5 + ratio * .25, 1.2), s, .30) * dust * .95;
      color += vec3(.42, .20, .72) * plain * beam(p, vec2(ratio * .06, 1.15), vec2(ratio * (.34 + sin(time * .31) * .16), .25), .22) * dust * .8;
      color += vec3(.30, .22, .80) * plain * beam(p, vec2(ratio * .94, 1.15), vec2(ratio * (.66 + sin(time * .27 + 2.) * .16), .25), .22) * dust * .8;
      color += vec3(.55, .32, .72) * (1. - smoothstep(0., .55, length((p - s) * vec2(.7, 1.4)))) * fog * .5;
      color *= mix(.42, 1., plain);
      color *= start * mix(.35, 1., smoothstep(-.05, .5, uv.y));
      color += (hash(gl_FragCoord.xy + fract(time)) - .5) * .03;
      gl_FragColor = vec4(color, 1.);
    }`;

  const run = () => {
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return console.warn(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'at');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['size', 'spot', 'time', 'start', 'plain'].map(name => [name, gl.getUniformLocation(program, name)]));

    const spot = { x: .5, y: .75 }, aim = { x: .5, y: .75 };
    let hand = -1e9, visible = true, frame = 0, first = 0;
    const draw = stamp => {
      first ||= stamp;
      const time = stamp / 1000;
      const free = calm.matches ? { x: .52, y: .72 } : { x: .5 + Math.sin(time * .37) * .34, y: .7 + Math.sin(time * .53) * .1 };
      Object.assign(aim, stamp - hand > 2500 ? free : {});
      const pull = calm.matches ? 1 : .045;
      spot.x += (aim.x - spot.x) * pull;
      spot.y += (aim.y - spot.y) * pull;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.size, canvas.width, canvas.height);
      gl.uniform2f(u.spot, spot.x, spot.y);
      gl.uniform1f(u.time, time % 1000);
      gl.uniform1f(u.plain, scene.dataset.photo ? 0 : 1);
      gl.uniform1f(u.start, calm.matches ? 1 : Math.min(1, (stamp - first) / 1600));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = stamp => { draw(stamp); frame = visible && !calm.matches ? requestAnimationFrame(loop) : 0; };
    const wake = () => { if (!frame) frame = requestAnimationFrame(loop); };

    const fit = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio, 1.5, 1920 / canvas.clientWidth);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      wake();
    });
    fit.observe(canvas);
    const eye = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
    eye.observe(scene);
    calm.addEventListener('change', wake);
    scene.addEventListener('pointermove', event => {
      const box = canvas.getBoundingClientRect();
      aim.x = (event.clientX - box.left) / box.width;
      aim.y = 1 - (event.clientY - box.top) / box.height;
      hand = performance.now();
    });
    canvas.addEventListener('webglcontextlost', () => canvas.classList.remove('ready'));
    canvas.classList.add('ready');
  };
  run();
}
