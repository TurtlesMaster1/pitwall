// Garage turntable. Share the NOVA model and paint with the livery editor.
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { NOVA, novaStatic, novaPreviewMats } from "./nova.js";

// Painted concrete in car coordinates (metres). Bake the diffuse contact under
// the floor and each tyre once. The key light casts the car's actual shadow.
function pitFloor() {
  const canvas = document.createElement("canvas");
  const size = canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d");
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 12, size / 12);
  const light = ctx.createRadialGradient(-.4, .4, 0, -.4, .4, 5.6);
  light.addColorStop(0, "#585b60");
  light.addColorStop(.56, "#383b3f");
  light.addColorStop(1, "#0e1013");
  ctx.fillStyle = light;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.fillStyle = "#15171b60";
  for (const z of [-2.3, 2.3]) ctx.fillRect(-6, z, 12, .012);
  for (const x of [-3.8, 3.8]) ctx.fillRect(x, -6, .012, 12);
  for (const sign of [-1, 1]) {
    ctx.fillStyle = "#e6e3d94a";
    ctx.fillRect(-3.3, sign * 1.53, 6.4, sign * .045);
    for (const x of [NOVA.wheel.FL.x, NOVA.wheel.RL.x]) {
      ctx.fillRect(x - .025, sign * 1.25, .05, sign * .52);
    }
  }
  function shade(x, z, w, h, strength) {
    ctx.save();
    ctx.translate(x, z);
    ctx.scale(w, h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shade(-.2, 0, 3.8, 1.65, .95);
  shade(-.55, 0, 2.55, 1.16, .95);
  shade(2.55, 0, .64, 1.35, .83);
  for (const { x, z } of Object.values(NOVA.wheel)) {
    shade(x, z, .72, .58, .85);
    shade(x, z, .32, .30, 1);
    shade(x, z, .20, .34, 1);
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (Math.random() - .5) * 16;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  // Extend the dark outer edge beyond the camera's far plane at low angles.
  map.repeat.set(8, 8);
  map.offset.set(-3.5, -3.5);
  const floor = new T.Mesh(new T.PlaneGeometry(96, 96),
    new T.MeshStandardMaterial({ map, roughness: .9, envMapIntensity: 0 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  return floor;
}

export async function tunnel(canvas, signal, color = "#fc203e") {
  const host = canvas.parentElement;
  const parts = await novaStatic(0).catch(() => novaStatic());
  if (signal.aborted) return;
  const scene = new T.Scene();
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  const key = new T.DirectionalLight(0xfff7ee, 2.6);
  let controls, observer, env, floor;
  function dispose() {
    controls?.dispose();
    observer?.disconnect();
    // The static model and its base materials are shared between previews.
    floor?.geometry.dispose();
    floor?.material.map.dispose();
    floor?.material.dispose();
    key.shadow.dispose();
    env?.dispose();
    renderer.dispose();
  }
  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = T.AgXToneMapping;
    renderer.toneMappingExposure = .87;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.VSMShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const room = new RoomEnvironment(), pm = new T.PMREMGenerator(renderer);
    env = pm.fromScene(room, .085);
    room.dispose(); pm.dispose();
    scene.environment = env.texture;
    scene.background = new T.Color(0x0d0f12);
    scene.fog = new T.Fog(0x0d0f12, 11, 16);
    const material = novaPreviewMats(color, null);
    const tyre = new T.MeshStandardMaterial({ color: 0x181a1e, roughness: .78, envMapIntensity: .4 });
    for (const part of parts) {
      const mesh = new T.Mesh(part.g, part.name === "F1_Rubber" ? tyre : material(part));
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
    key.position.set(3, 8, 2);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 15 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    key.shadow.normalBias = .012;
    const fill = new T.HemisphereLight(0xf0f5ff, 0x4d4842, .6);
    const rim = new T.DirectionalLight(0xe2ebff, 1.18);
    rim.position.set(-2, 2, -5);
    floor = pitFloor();
    scene.add(floor, key, fill, rim);
    const camera = new T.PerspectiveCamera(35, 1, .1, 40);
    controls = new OrbitControls(camera, canvas);
    controls.enablePan = controls.enableZoom = false;
    controls.maxPolarAngle = Math.PI * .475;
    controls.minPolarAngle = .13;
    controls.target.set(-.13, .46, 0);
    const draw = () => renderer.render(scene, camera);
    const resize = () => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(.40 / camera.aspect));
      camera.updateProjectionMatrix();
      draw();
    };
    function reset() {
      camera.position.set(5.2, 4.25, -6.8);
      controls.update();
    }
    reset();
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
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(host);
    return { dispose };
  } catch (error) { dispose(); throw error; }
}
