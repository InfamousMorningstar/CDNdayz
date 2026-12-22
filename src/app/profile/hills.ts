import {
  BufferAttribute, BufferGeometry, Color, MathUtils, Mesh, PerspectiveCamera, PlaneGeometry,
  Points, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three';

export type Hill = { at: number; hours: number };
export type Pin = { at: number; death: boolean };
export type Land = { start: number; hills: Hill[]; pins: Pin[]; line: string; glow: string; ground: string; snow: boolean };

// Half a unit per day. The path wanders between the hills so there's always one coming up.
const STEP = .5;
const path = (x: number) => Math.sin(x * .24) * 2.1 + Math.sin(x * .09 + 1) * 1.6;

function noise(x: number, z: number) {
  return Math.sin(x * .7 + z * .31) * .24 + Math.sin(z * .9 - x * .37) * .2 + Math.sin(x * 1.63 + z * 1.27) * .075;
}

const landVertex = /* glsl */ `
  uniform float rise;
  varying vec3 spot, face;
  void main() {
    vec3 p = position;
    p.y *= rise;
    spot = p;
    face = normalize(vec3(normal.x * rise, normal.y, normal.z * rise));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }
`;
const landFragment = /* glsl */ `
  uniform vec3 ground, line, glow;
  varying vec3 spot, face;
  float ring(float h) {
    float w = fwidth(h);
    return (1. - smoothstep(.6, 1.5, abs(fract(h - .5) - .5) / w)) * (1. - smoothstep(.22, .65, w));
  }
  void main() {
    float away = distance(spot, cameraPosition);
    float sun = max(0., dot(normalize(face), normalize(vec3(.72, .42, -.55))));
    float top = smoothstep(.9, 3.6, spot.y);
    vec3 ink = mix(line, glow, top);
    // Low sun from the right, so every hill has a lit side and a dark one.
    vec3 color = ground * (.5 + 2.1 * sun) + glow * pow(sun, 2.5) * .42;
    color += ink * (ring(spot.y * 5.) * .22 + ring(spot.y) * .6) * (.55 + .7 * sun);
    float haze = smoothstep(5., 27., away);
    color = mix(color, ground * 1.6 + line * .1 + glow * .09, haze * .8);
    gl_FragColor = vec4(color, (1. - smoothstep(21., 33., away)) * smoothstep(0., 1.6, away));
    #include <colorspace_fragment>
  }
`;

const dotVertex = /* glsl */ `
  attribute vec3 tint;
  uniform float size, rise;
  varying vec3 color;
  void main() {
    color = tint;
    vec4 p = modelViewMatrix * vec4(position.x, position.y * rise, position.z, 1.);
    gl_Position = projectionMatrix * p;
    gl_PointSize = size / -p.z;
  }
`;
const dotFragment = /* glsl */ `
  varying vec3 color;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float core = 1. - smoothstep(.12, .2, d);
    float halo = pow(max(0., 1. - d), 2.6) * .6;
    gl_FragColor = vec4(mix(color, vec3(1.), core * .55), max(core, halo));
    #include <colorspace_fragment>
  }
`;
// Snow in winter, dust the rest of the year. It wraps around the camera so we only need a few.
const airVertex = /* glsl */ `
  uniform float time, size, fall;
  varying float fade;
  void main() {
    vec3 box = vec3(16., 8., 16.);
    vec3 p = position * box + vec3(sin(time * .3 + position.z * 40.) * .3 - time * .12, -time * fall, time * .05);
    p = mod(p - cameraPosition, box) - box * .5;
    fade = 1. - smoothstep(3., 8., length(p));
    vec4 v = viewMatrix * vec4(p + cameraPosition, 1.);
    gl_Position = projectionMatrix * v;
    gl_PointSize = min(size / -v.z, size * .35);
  }
`;
const airFragment = /* glsl */ `
  uniform vec3 line;
  varying float fade;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    gl_FragColor = vec4(mix(line, vec3(1.), .6), (1. - smoothstep(.2, 1., d)) * fade * .6);
  }
`;

export function draw(canvas: HTMLCanvasElement, story: HTMLElement, land: Land, still: boolean) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  const scene = new Scene();
  const camera = new PerspectiveCamera(46, 1, .1, 60);
  const dayX = (at: number) => (at - land.start) / 86400000 * STEP;
  const peaks = land.hills.map(({ at, hours }, i) => {
    const x = dayX(at) + STEP / 2;
    return { x, z: path(x) + (i % 2 ? 3.1 : -3.3), tall: .55 + 1.05 * Math.sqrt(Math.min(hours, 12)) };
  });
  const finish = Math.max(6, ...peaks.map(p => p.x)) + 1;

  function height(x: number, z: number) {
    let y = noise(x, z) + .35 * Math.max(0, Math.abs(z - path(x)) - 5);
    for (const p of peaks) {
      const dx = (x - p.x) / .95, dz = (z - p.z) / 1.5;
      const d = dx * dx + dz * dz;
      if (d < 9) y += p.tall * Math.exp(-d);
    }
    return y;
  }

  const uniforms = {
    ground: { value: new Color(land.ground) }, line: { value: new Color(land.line) }, glow: { value: new Color(land.glow) },
    rise: { value: still ? 1 : 0 }, time: { value: 0 }, fall: { value: land.snow ? .34 : .05 },
  };
  const length = finish + 44;
  const plane = new PlaneGeometry(length, 34, Math.min(720, Math.round(length * 9)), 190);
  plane.rotateX(-Math.PI / 2);
  plane.translate(length / 2 - 12, 0, 0);
  const spots = plane.attributes.position;
  for (let i = 0; i < spots.count; i++) spots.setY(i, height(spots.getX(i), spots.getZ(i)));
  plane.computeVertexNormals();
  const soil = new ShaderMaterial({ uniforms, vertexShader: landVertex, fragmentShader: landFragment, transparent: true });
  scene.add(new Mesh(plane, soil));

  const pinSize = { value: 1 }, airSize = { value: 1 };
  const where: number[] = [], tint: number[] = [];
  const red = new Color('#ff5a43');
  land.pins.forEach(({ at, death }, i) => {
    const x = dayX(at), z = path(x) + (death ? (i % 2 ? 1.15 : -1.3) : 0);
    where.push(x, height(x, z) + .16, z);
    tint.push(...(death ? red : uniforms.glow.value).toArray());
  });
  const pins = new BufferGeometry();
  pins.setAttribute('position', new BufferAttribute(new Float32Array(where), 3));
  pins.setAttribute('tint', new BufferAttribute(new Float32Array(tint), 3));
  const pinSkin = new ShaderMaterial({
    uniforms: { ...uniforms, size: pinSize }, vertexShader: dotVertex, fragmentShader: dotFragment, transparent: true, depthWrite: false,
  });
  if (where.length) scene.add(new Points(pins, pinSkin));

  const air = new BufferGeometry();
  air.setAttribute('position', new BufferAttribute(Float32Array.from({ length: 420 * 3 }, Math.random), 3));
  const airSkin = new ShaderMaterial({
    uniforms: { ...uniforms, size: airSize }, vertexShader: airVertex, fragmentShader: airFragment, transparent: true, depthWrite: false,
  });
  const flakes = new Points(air, airSkin);
  flakes.frustumCulled = false;
  if (!still) scene.add(flakes);

  let raf = 0, last = 0, at = 0, visible = true, born = 0;
  let slow = 0, sharp = 1;
  const target = new Vector3();

  function layout() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio, 1.75, Math.sqrt(2600000 / (w * h))) * sharp;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 60 : 46;
    // The words sit on the left, so slide the view over on wide screens.
    if (w > 900) camera.setViewOffset(w, h, -w * .13, 0, w, h);
    else camera.setViewOffset(w, h, 0, -h * .1, w, h);
    pinSize.value = h * ratio * .5;
    airSize.value = h * ratio * .035;
    wake();
  }

  function scrolled() {
    const box = story.getBoundingClientRect();
    const span = box.height - canvas.clientHeight;
    return span > 50 ? MathUtils.clamp(-box.top / span, 0, 1) : 0;
  }

  function wake() {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
  }

  function frame(now: number) {
    raf = 0;
    const gap = last ? Math.min(100, now - last) : 16;
    last = now;
    born ||= now;
    if (!still) {
      at += (scrolled() - at) * (1 - Math.exp(-gap / 260));
      uniforms.time.value += gap / 1000;
      const t = Math.min(1, (now - born) / 2600);
      uniforms.rise.value = 1 - (1 - t) ** 4;
      slow = gap > 26 ? slow + 1 : Math.max(0, slow - .25);
      if (slow > 20 && sharp > .55) {
        slow = 0;
        sharp *= .8;
        layout();
      }
    }
    const dive = MathUtils.smoothstep(at, .01, .13);
    const lift = MathUtils.smoothstep(at, .86, 1);
    const x = MathUtils.lerp(-4.5, finish - 7.5, MathUtils.smoothstep(at, 0, .9) * .5 + Math.min(1, at / .9) * .5);
    const sway = Math.sin(uniforms.time.value * .22) * .12;
    const high = MathUtils.lerp(5.4, 2.3, dive) + lift * 2.1;
    camera.position.set(x, Math.max(high, height(x, path(x)) + 1.1) + sway * .4, path(x) + sway);
    target.set(x + 8, MathUtils.lerp(2.3, 1.75, dive) + lift * 1.2, path(x + 6));
    camera.lookAt(target);
    renderer.render(scene, camera);
    if (!still) wake();
  }

  const size = new ResizeObserver(layout);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    wake();
  });
  const back = () => { last = 0; wake(); };
  size.observe(canvas);
  seen.observe(canvas);
  document.addEventListener('visibilitychange', back);
  layout();

  return () => {
    cancelAnimationFrame(raf);
    size.disconnect();
    seen.disconnect();
    document.removeEventListener('visibilitychange', back);
    [plane, pins, air, soil, pinSkin, airSkin].forEach(part => part.dispose());
    renderer.dispose();
  };
}
