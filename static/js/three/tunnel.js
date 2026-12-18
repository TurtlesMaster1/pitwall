// Compact, isolated NOVA preview. Streamlines illustrate the setup choice, not measured CFD.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

function streamlines() {
  const points = [], phase = [];
  const bell = x => Math.exp(-x * x);
  for (let i = -8; i <= 8; i++) {
    const z = i * .205, side = Math.abs(z);
    for (let n = 0; n < 100; n++) {
      for (const j of [n, n + 1]) {
        const x = 6 - j * .12;
        const roof = bell((x + .48) / 1.76) * bell(side / .66);
        const wing = bell((x + 2.8) / .78) * bell(side / 1.12);
        const tyre = bell((side - .8) / .38) * (bell((x - 1.55) / .96) + bell((x + 2) / .89));
        points.push(x, .48 + roof * .99 + wing * .93 + tyre * .47, z * (1 + .32 * bell(x / 2.85)));
        phase.push(i * .317);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("phase", new T.Float32BufferAttribute(phase, 1));
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, lift: { value: 0 } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float lift;
      attribute float phase;
      varying vec2 flow;
      void main() {
        vec3 p = position;
        p.y += lift * smoothstep(1.0, 4.8, -p.x) * (1.0 - smoothstep(0.45, 1.6, abs(p.z)));
        flow = vec2(p.x, phase);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      varying vec2 flow;
      uniform float time;
      void main() {
        float wave = fract(flow.x * 0.34 + flow.y + time);
        float edge = 1.0 - smoothstep(3.3, 6.0, abs(flow.x));
        gl_FragColor = vec4(0.38, 0.85, 1.0, edge * (0.13 + 0.76 * pow(1.0-wave, 5.0)));
      }`,
  });
  return new T.LineSegments(geometry, material);
}

export async function tunnel(canvas, signal, reduced, setup, paint = () => "#fc203e") {
  const host = canvas.parentElement;
  const decoder = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/");
  decoder.setWorkerLimit(1);
  let car;
  try {
    car = (await new GLTFLoader().setDRACOLoader(decoder).loadAsync("/assets/car_nova_l1.glb")).scene;
  } finally { decoder.dispose(); }
  if (signal.aborted) return;
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  let controls, frame, observer, env;
  function dispose() {
    cancelAnimationFrame(frame);
    controls?.dispose();
    observer?.disconnect();
    scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    env?.dispose();
    renderer.dispose();
  }
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    const room = new RoomEnvironment(), pm = new T.PMREMGenerator(renderer);
    env = pm.fromScene(room, .045);
    room.dispose(); pm.dispose();
    scene.environment = env.texture;
    const panels = new Set();
    car.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      if (/^(F1_Livery|LIVW_F1_Paint|F1_Paint|DRV_Suit|HLM_Livery)/.test(m.name)) {
        panels.add(m); m.color.set(paint()); m.roughness = .27; m.metalness = .4;
      } else if (/F1_Rubber/.test(m.name)) {
        m.color.set("#12141b"); m.roughness = .94; m.metalness = 0; m.envMapIntensity = .28;
      } else if (/F1_Carbon/.test(m.name)) {
        m.color.set("#151822"); m.metalness = .35; m.roughness = .43;
      } else if (/F1_Accent/.test(m.name)) m.color.set("#f4f6ff");
    });
    const sun = new T.DirectionalLight(0xffffff, 2.45);
    sun.position.set(4, 7, -4);
    const rim = new T.DirectionalLight(0x7fcaff, 3.2);
    rim.position.set(-1, 2, 6);
    const grid = new T.GridHelper(24, 32, 0x73b3cc, 0x73b3cc);
    grid.material.transparent = true; grid.material.opacity = .12;
    const shadow = new T.Mesh(new T.CircleGeometry(1, 64),
      new T.MeshBasicMaterial({color: 0x020509, transparent: true, opacity: .64}));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(3.24, 1.28, 1); shadow.position.set(-.13, .008, 0);
    const flow = streamlines();
    scene.add(car, grid, shadow, flow, sun, rim);
    const camera = new T.PerspectiveCamera(35, 1, .1, 40);
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = controls.enableZoom = false;
    controls.maxPolarAngle = Math.PI * .485;
    controls.minPolarAngle = .13;
    controls.target.set(-.13, .48, 0);
    const draw = () => renderer.render(scene, camera);
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(.42 / camera.aspect));
      camera.updateProjectionMatrix();
      draw();
    };
    function reset() {
      camera.position.set(5.3, 3.5, -6.95);
      controls.update();
    }
    const uniforms = flow.material.uniforms;
    let speed = 1, last = 0;
    function update() {
      for (const panel of panels) panel.color.set(paint());
      const mode = setup();
      uniforms.lift.value = { grip: .97, balanced: .52, speed: .18 }[mode];
      speed = { grip: 1.05, balanced: 1.42, speed: 1.85 }[mode];
      draw();
    }
    function animate(now) {
      if (signal.aborted || !flow.visible || reduced || document.hidden || renderer.getContext().isContextLost()) return;
      frame = requestAnimationFrame(animate);
      if (now - last < 33) return;
      uniforms.time.value += Math.min(60, now - last) * .001 * speed;
      last = now;
      draw();
    }
    function restart() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(animate);
    }
    controls.addEventListener("change", draw);
    canvas.addEventListener("keydown", e => {
      if (e.key === "Home") reset();
      else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
        s.theta += e.key === "ArrowRight" ? .25 : e.key === "ArrowLeft" ? -.25 : 0;
        s.phi += e.key === "ArrowDown" ? .12 : e.key === "ArrowUp" ? -.12 : 0;
        camera.position.setFromSpherical(s).add(controls.target);
        controls.update();
      } else return;
      e.preventDefault(); e.stopPropagation();
    }, {signal});
    host.querySelector("[data-reset]").addEventListener("click", reset, { signal });
    host.querySelector("[data-air]").addEventListener("click", e => {
      flow.visible = !flow.visible;
      e.currentTarget.setAttribute("aria-pressed", String(flow.visible));
      draw(); restart();
    }, { signal });
    document.addEventListener("visibilitychange", restart, {signal});
    reset(); resize(); update(); restart();
    observer = new ResizeObserver(resize);
    observer.observe(host);
    return { dispose, update };
  } catch (error) { dispose(); throw error; }
}
