import {
  MathUtils, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  Texture, Vector2, WebGLRenderer,
} from 'three';
import { fragmentShader, vertexShader } from './light';

export async function paint(host: HTMLElement, gl: WebGL2RenderingContext, signal: AbortSignal, small: boolean) {
  const frame = host.parentElement!;
  const story = frame.parentElement!;
  const canvas = gl.canvas as HTMLCanvasElement;
  const pictures = [...host.querySelectorAll('img')];
  const [hill, glass] = await Promise.all(pictures.map(async picture => {
    const image = new Image();
    image.src = picture.currentSrc;
    await image.decode();
    return new Texture(image);
  }));
  signal.throwIfAborted();
  hill.needsUpdate = glass.needsUpdate = true;
  const renderer = new WebGLRenderer({ context: gl, canvas, alpha: false });
  const scene = new Scene();
  const camera = new PerspectiveCamera(2 * Math.atan(.5) * 180 / Math.PI, 1, .1, 40);
  const uniforms = {
    hill: { value: hill }, glass: { value: glass }, portrait: { value: small },
    shift: { value: new Vector2() }, current: { value: 1 }, curb: { value: small ? .256 : .246 },
  };
  const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms });
  const wall = new Mesh(new PlaneGeometry(), material);
  wall.position.z = -10;
  scene.add(wall);
  const aim = new Vector2(), drift = new Vector2();
  let visible = true, progress = 0, last = 0, time = 0, raf = 0;
  let compact = false;
  let quality = 1, dropped = 0, samples = 0;

  function wake() {
    if (!raf && visible && !document.hidden && !signal.aborted) raf = requestAnimationFrame(draw);
  }

  function scroll() {
    const span = story.offsetHeight - frame.offsetHeight;
    progress = span ? MathUtils.clamp(-story.getBoundingClientRect().top / span, 0, 1) : 0;
    frame.toggleAttribute('data-end', progress > .8);
    wake();
  }

  function layout() {
    const box = host.getBoundingClientRect();
    const r = pictures[0].getBoundingClientRect();
    const w = box.width, h = box.height;
    if (!w || !h) return;
    compact = !small && h <= 710;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const ratio = Math.min(devicePixelRatio, 1.65, Math.sqrt(2400000 / (w*h))) * quality;
    renderer.setSize(Math.round(w*ratio), Math.round(h*ratio), false);
    wall.scale.set(10*r.width/h, 10*r.height/h, 1);
    wall.position.x = 10*(r.left-box.left+(r.width-w)/2)/h;
    wall.position.y = 10*(box.top-r.top+(h-r.height)/2)/h;
    scroll();
  }

  function draw(now: number) {
    raf = 0;
    if (document.hidden || !visible) { last = 0; return; }
    const paused = host.hasAttribute('data-paused');
    const delta = last ? now-last : 16;
    if (!paused && delta < 14) return wake();
    last = now;
    if (!paused) {
      time += Math.min(delta, 50) / 1000;
      drift.lerp(aim, 1-Math.exp(-delta/280));
      if (delta > 24 && delta < 200) dropped++;
      if (++samples === 75) {
        if (dropped > 14 && quality > .65) {
          quality *= .8;
          layout();
        }
        dropped = samples = 0;
      }
    }

    const push = MathUtils.smoothstep(progress, 0, 1);
    const x = .005*drift.x + .002*Math.sin(time*.32);
    const y = .004*drift.y + .002*Math.sin(time*.43);
    // Push towards the sign without sliding it out from above the invite.
    const zoom = (small ? .048 : .086)*push + .005*(1-Math.cos(time*.32));
    camera.position.set(wall.scale.x*(x-(small ? .05 : .25)*zoom) + wall.position.x*zoom,
      wall.scale.y*y + (compact ? .24 : -.09)*push, -10*zoom);
    uniforms.shift.value.set(-x*.74 + .009*push, -y*.75 + .005*push);
    const dip = Math.max(0, Math.cos(time*.69 - 3.1))**96;
    uniforms.current.value = 1 + .13*push + .014*Math.sin(time*2.3) - .24*dip;
    renderer.render(scene, camera);
    if (!paused) wake();
  }

  const resize = new ResizeObserver(layout);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(raf);
    resize.disconnect();
    observer.disconnect();
    canvas.remove();
    frame.removeAttribute('data-live');
    frame.removeAttribute('data-end');
    hill.dispose();
    glass.dispose();
    material.dispose();
    wall.geometry.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });

  layout();
  renderer.render(scene, camera);
  host.append(canvas);
  frame.setAttribute('data-live', '');
  scroll();
  resize.observe(host);
  observer.observe(frame);
  window.addEventListener('scroll', scroll, { passive: true, signal });
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') aim.set(2 * e.clientX / innerWidth - 1, 1 - 2 * e.clientY / innerHeight);
  }, { passive: true, signal });
  window.addEventListener('deviceorientation', e => {
    if (e.gamma == null || e.beta == null) return;
    aim.set(e.gamma/27,(45-e.beta)/32).clampScalar(-1,1);
  }, { passive: true, signal });
  document.addEventListener('visibilitychange', () => {
    last = 0;
    wake();
  }, { signal });
  frame.querySelector('.five-pause')?.addEventListener('click', wake, { signal });
}
