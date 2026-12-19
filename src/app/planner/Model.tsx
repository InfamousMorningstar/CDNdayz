'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { edge, size, type Piece } from '@/lib/blueprint';

export default function Model({ parts }: { parts: Piece[] }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    // A canvas keeps one GL context for life, so each run needs its own;
    // reusing one after forceContextLoss() below would leave 3D dead.
    const el = document.createElement('canvas');
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', '3D base model. Drag to orbit and pinch or scroll to zoom.');
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only known once WebGL is tried
      setFailed(true);
      return;
    }
    parent.append(el);
    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-5,5,5,-5,.1,100);
    const controls = new OrbitControls(cam, el);
    const center = new THREE.Vector3();
    const bounds = new THREE.Box3();
    for (const p of parts) {
      bounds.expandByPoint(new THREE.Vector3(p.x, p.level, p.z));
      bounds.expandByPoint(new THREE.Vector3(p.x+1, p.level+1, p.z+1));
    }
    if (!parts.length) center.set(4,0,4);
    else bounds.getCenter(center);
    const span = Math.max(4.7, bounds.getSize(new THREE.Vector3()).length() + .8);
    cam.position.copy(center).add(new THREE.Vector3(7,6,10));
    controls.target.copy(center);
    controls.maxPolarAngle = Math.PI / 2 - .02;
    controls.minZoom = .45;
    controls.maxZoom = 6;
    controls.update();
    const light = new THREE.DirectionalLight(0xffe7bf, 2.6);
    light.position.set(5,9,4);
    scene.add(light, new THREE.HemisphereLight(0xfff7ed,0x889ba4,1.9));
    const grid = new THREE.GridHelper(size, size, 0x73938e, 0x456460);
    grid.position.set(size/2,-.12,size/2);
    scene.add(grid);
    const box = new THREE.BoxGeometry();
    const palette = [0xc89765,0xb58252,0x785437,0x4a362a,0x486f6b,0x9c643f].map(color => new THREE.MeshStandardMaterial({ color, roughness:.9 }));
    const boards: THREE.Matrix4[][] = palette.map(() => []);
    for (const p of parts) {
      const rotation = new THREE.Matrix4().makeRotationY(-p.turn * Math.PI/2);
      rotation.setPosition(p.x+.5, p.level, p.z+.5);
      function plank(x:number, y:number, z:number, w:number, h:number, d:number, color:number) {
        const transform = new THREE.Matrix4().makeScale(w,h,d);
        transform.setPosition(x,y,z);
        boards[color].push(transform.premultiply(rotation));
      }
      if (edge(p.kind)) {
        const gate = p.kind === 'Gate' || p.kind === 'Door';
        const h = p.kind === 'Gate' || p.kind === 'Fence' ? .78 : 1;
        for (const x of [-.46,.46]) plank(x,h/2,-.5,.072,h,.082,3);
        if (p.kind === 'Door') {
          for (const x of [-.31,.31]) plank(x,.5,-.5,.22,1,.055,2);
          plank(0,.92,-.5,.42,.16,.072,2);
          plank(0,.41,-.5,.38,.81,.054,4);
          plank(.13,.4,-.46,.045,.045,.036,0);
        } else {
          for (let j=0;j<10;j++) plank(0,(j+.5)*h/10,-.5,.85,h/10-.006,.045,gate ? 4 : j%2);
        }
        for (const y of [.12,h-.12]) plank(0,y,-.465,.92,.045,.026,3);
      } else if (p.kind === 'Stairs') {
        for (let j=0;j<10;j++) plank(0,.05+j/10,.45-j/10,.8,.08,.105,j%2);
        for (const x of [-.36,.36]) for (let j=1;j<10;j+=2) plank(x,j/20,.45-j/10,.06,j/10,.06,2);
      } else {
        for (let j=0;j<10;j++) plank(0,-.025,-.45+j/10,1,.05,.097,j%2);
        if (p.kind === 'Foundation') for (const x of [-.43,.43]) plank(x,-.08,0,.1,.085,1,2);
      }
    }
    const meshes = boards.map((transforms,i) => {
      const mesh = new THREE.InstancedMesh(box,palette[i],transforms.length);
      transforms.forEach((m,j) => mesh.setMatrixAt(j,m));
      scene.add(mesh);
      return mesh;
    });
    const draw = () => renderer.render(scene,cam);
    const observer = new ResizeObserver(() => {
      const { clientWidth:w, clientHeight:h } = el;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio,2));
      renderer.setSize(w,h,false);
      cam.right = span/2 * Math.max(1,w/h);
      cam.left = -cam.right;
      cam.top = span/2 * Math.max(1,h/w);
      cam.bottom = -cam.top;
      cam.updateProjectionMatrix();
      draw();
    });
    observer.observe(el);
    controls.addEventListener('change', draw);
    return () => {
      observer.disconnect();
      controls.dispose();
      meshes.forEach(mesh=>mesh.dispose());
      grid.dispose();
      box.dispose();
      palette.forEach(m=>m.dispose());
      // Release the GL context now instead of waiting for GC; browsers cap
      // live contexts at ~16.
      renderer.forceContextLoss();
      renderer.dispose();
      el.remove();
    };
  }, [parts]);
  return failed ? <p>3D needs WebGL. Switch to Plan to keep building.</p> : <div ref={host} />;
}
