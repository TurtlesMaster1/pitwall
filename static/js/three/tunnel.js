// Compact, isolated NOVA preview. Streamlines illustrate the setup choice, not measured CFD.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

function streamlines() {
  // NOVA faces +X. Route the centre stream over the cockpit, the inner pair
  // over the shoulders and the outer pair around the tyres.
  const points = [], tangents = [], coords = [], indices = [];
  const segments = 96;
  for (const lane of [-2, -1, 0, 1, 2]) {
    const side = Math.sign(lane), outer = Math.abs(lane) === 2;
    const path = outer ? [
      [6, .32, 1.02], [3.2, .35, 1.09], [1.5, .46, 1.32], [0, .4, 1.34],
      [-2, .44, 1.39], [-3.2, .44, 1.36], [-6, .54, 1.18],
    ] : [
      [6, .52, .46], [3, .60, .47], [1.55, .91, .49], [.25, 1.22, .52],
      [-.7, 1.33, .50], [-2.2, 1.23, .46], [-3.1, 1.31, .44], [-6, 1.5, .38],
    ];
    const shoulderDrop = Math.abs(lane) === 1 ? .13 : 0;
    const curve = new T.CatmullRomCurve3(path.map(([x, y, z]) =>
      new T.Vector3(x, y - shoulderDrop, z * side)));
    const samples = curve.getSpacedPoints(segments);
    for (let i = 0; i <= segments; i++) {
      const tangent = samples[Math.min(i + 1, segments)].clone().sub(samples[Math.max(i - 1, 0)]).normalize();
      const k = points.length / 3;
      for (const edge of [-1, 1]) {
        points.push(...samples[i]);
        tangents.push(...tangent);
        coords.push(i / segments, edge, lane * .38);
      }
      if (i < segments) indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute("tangentDir", new T.Float32BufferAttribute(tangents, 3));
  geometry.setAttribute("stream", new T.Float32BufferAttribute(coords, 3));
  geometry.setIndex(indices);
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, lift: { value: 0 } },
    transparent: true, depthWrite: false, side: T.DoubleSide,
    // Keep the livery clear even when the nearest stream is in front of it.
    stencilWrite: true, stencilFunc: T.NotEqualStencilFunc, stencilRef: 1,
    vertexShader: `
      uniform float lift;
      attribute vec3 tangentDir, stream;
      varying vec3 flow;
      void main() {
        vec3 p = position;
        float wake = smoothstep(2.5, 6.0, -p.x);
        p.y += lift * wake * (1.0 - smoothstep(0.5, 1.3, abs(p.z)));
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        vec3 across = cross(normalize(view.xyz), mat3(modelViewMatrix) * tangentDir);
        view.xyz += across * stream.y * (0.066 + 0.075 * wake);
        flow = stream;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 flow;
      uniform float time;
      void main() {
        float pulse = 0.5 + 0.5 * cos(6.283185 * (flow.x * 2.0 - time + flow.z));
        float fade = smoothstep(0.0, 0.22, flow.x) * (1.0 - smoothstep(0.77, 1.0, flow.x));
        float d = flow.y * flow.y;
        float mist = 0.28 * exp(-4.5 * d) + 0.72 * exp(-44.0 * d);
        gl_FragColor = vec4(0.76, 0.90, 1.0, fade * mist * (0.08 + 0.38 * pulse * pulse));
      }`,
  });
  material.forceSinglePass = true;
  return new T.Mesh(geometry, material);
}

export async function tunnel(canvas, signal, reduced, setup, color = "#fc203e") {
  const host = canvas.parentElement;
  const decoder = new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/gltf/");
  decoder.setWorkerLimit(1);
  let car;
  try {
    car = (await new GLTFLoader().setDRACOLoader(decoder).loadAsync("/assets/car_nova_l1.glb")).scene;
  } finally { decoder.dispose(); }
  if (signal.aborted) return;
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, stencil: true, antialias: true, powerPreference: "low-power" });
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
    car.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      m.stencilWrite = true;
      m.stencilRef = 1;
      m.stencilZPass = T.ReplaceStencilOp;
      if (/^(F1_Livery|LIVW_F1_Paint|F1_Paint|DRV_Suit|HLM_Livery)/.test(m.name)) {
        m.color.set(color); m.roughness = .27; m.metalness = .4;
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
    grid.material.transparent = true; grid.material.opacity = .07;
    const shadow = new T.Mesh(new T.CircleGeometry(1, 64),
      new T.MeshBasicMaterial({color: 0x020509, transparent: true, opacity: .64}));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(3.24, 1.28, 1); shadow.position.set(-.13, .008, 0);
    const airToggle = host.querySelector("[data-air]");
    const flow = streamlines();
    flow.visible = airToggle.getAttribute("aria-pressed") === "true";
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
      const mode = setup();
      uniforms.lift.value = { grip: .72, balanced: .38, speed: .10 }[mode];
      speed = { grip: .38, balanced: .50, speed: .63 }[mode];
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
      if (flow.visible && !reduced) frame = requestAnimationFrame(animate);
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
    airToggle.addEventListener("click", () => {
      flow.visible = !flow.visible;
      airToggle.setAttribute("aria-pressed", String(flow.visible));
      draw(); restart();
    }, { signal });
    document.addEventListener("visibilitychange", restart, {signal});
    reset(); resize(); update(); restart();
    observer = new ResizeObserver(resize);
    observer.observe(host);
    return { dispose, update };
  } catch (error) { dispose(); throw error; }
}
