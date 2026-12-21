// Trailing spray is a field of overlapping ellipsoids. Integrate only the
// chord between the eye and the opaque depth at this pixel. Adding optical
// depths lets the two tyre plumes overlap without sorting or a 3D grid.
import * as THREE from "three";

const vertex = `
  attribute vec3 plume;
  varying vec3 exitPoint, eye, lamp, illumination;
  varying float density, exitDepth;
  void main() {
    // instanceMatrix maps the unit sphere to the plume. Divide by squared
    // scale to invert its orthogonal axes without a per-fragment inverse.
    mat3 axes = mat3(instanceMatrix);
    vec3 center = instanceMatrix[3].xyz;
    vec3 ray = center - cameraPosition;
    eye = (-ray * axes) / vec3(dot(axes[0],axes[0]), dot(axes[1],axes[1]), dot(axes[2],axes[2]));
    exitPoint = position;
    lamp = vec3(plume.x,0.38,plume.y);
    density = plume.z;
    vec3 direction = normalize(ray);
    float backlight = 0.0;
    for (int i = 0; i < 4; i++) {
      vec3 light = flood[i].xyz - center;
      float mu = dot(direction, normalize(light));
      // Henyey-Greenstein phase, g = 0.55. Bound the near-field peak.
      float phase = 0.6975 * pow(max(0.22,1.3025-1.1*mu),-1.5);
      backlight += phase * flood[i].w / (100.0+dot(light,light));
    }
    illumination = vec3(0.095,0.115,0.14) + vec3(1.0,0.98,0.94)*backlight;
    vec4 view = viewMatrix * vec4(axes*position+center,1.0);
    exitDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }`;

const fragment = `
  uniform sampler2D depthMap;
  uniform vec2 planes, pixel;
  uniform mat4 inverseVP;
  uniform float time;
  varying vec3 exitPoint, eye, lamp, illumination;
  varying float density, exitDepth;
  void main() {
    vec2 uv = gl_FragCoord.xy * pixel;
    float z = texture2D(depthMap,uv).x;
    float depth = planes.x * planes.y / mix(planes.y, planes.x, z);
    vec3 ray = exitPoint-eye;
    float len = length(ray);
    ray /= len;
    float mid = -dot(eye,ray);
    vec3 closest = eye + ray * mid;
    float radius2 = 1.0-dot(closest,closest);
    if (radius2 <= 0.0) discard;
    float radius = sqrt(radius2);
    float a = max(-radius, -mid);
    float b = min(radius, len*depth/exitDepth-mid);
    if (a >= b) discard;
    // Exact integral of 1-r^2 over the clipped interval.
    float integral = (b-a) * (radius2-(b*b+a*b+a*a)/3.0);
    vec4 surface = inverseVP * vec4(uv*2.0-1.0,z*2.0-1.0,1.0);
    vec3 segment = (surface.xyz/surface.w-cameraPosition) * (exitDepth/depth);
    vec3 p = cameraPosition + segment * ((mid+0.5*(a+b))/len);
    // Cross two projections of advected noise to avoid long diagonal
    // streaks when the camera sits inside another car's wake.
    vec3 flow = p - vec3(1.6,0.43,0.9)*time;
    float twist = vn(flow.xz*0.93+flow.y*0.4);
    float roll = vn(flow.xy*1.6+twist+flow.z*0.25);
    float noise = 0.24*twist + 0.36*roll + 0.22*vn(flow.zy*4.1+roll)
      + 0.18*vn(flow.xy*14.0+flow.z*7.0);
    float tau = integral * density * (0.04+1.95*noise*noise);
    vec3 d = p-lamp;
    vec3 scatter = illumination + vec3(3.6,0.015,0.004)/(0.55+dot(d,d));
    gl_FragColor = vec4(tau*scatter,tau);
  }`;

const segments = 16;
export function sprayVolume(depth, time, noise) {
  const cap = 32 * segments * 2;
  const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const geometry = new THREE.BoxGeometry(2,2,2);
  const plume = new THREE.InstancedBufferAttribute(new Float32Array(cap*3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("plume", plume);
  const flood = Array.from({length:4}, () => new THREE.Vector4());
  const planes = new THREE.Vector2(), pixel = new THREE.Vector2(), inverseVP = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
    uniforms: { depthMap: { value: depth }, time, flood: { value: flood }, planes: { value: planes },
      pixel: { value: pixel }, inverseVP: { value: inverseVP } },
    vertexShader: "uniform vec4 flood[4];\n" + vertex,
    fragmentShader: noise + fragment,
    side: THREE.BackSide, depthWrite: false, depthTest: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  }), cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const paths = new Map(), oldColor = new THREE.Color();
  return {
    mesh, texture: buffer.texture,
    reset() { paths.clear(); },
    update(cars, camera, wet, lights, selected, chase) {
      lights.forEach((l,i) => flood[i].set(l.position.x,l.position.y,l.position.z,l.intensity*0.115));
      let count = 0;
      const seen = new Set();
      for (const c of cars) {
        if (wet < 0.06 || !(c.v >= 10) || (c.x-camera.position.x)**2+(c.y+camera.position.z)**2 > 210**2) continue;
        seen.add(c.id);
        const dx = Math.cos(c.h), dz = -Math.sin(c.h);
        const x = c.x - 2.8*dx, z = -c.y - 2.8*dz;
        let path = paths.get(c.id);
        if (!path) paths.set(c.id, path = []);
        const prev = path[0], step = 3.0;
        // Resample travel in metres so a dropped frame never punches holes
        // in the wake. Never bridge a pit reset or a live feed discontinuity.
        if (prev) {
          const distance = Math.hypot(x-prev.x,z-prev.z);
          if (distance > 18) path.length = 0;
          else for (let d = step; d <= distance; d += step) {
            path.unshift({ x: prev.x+(x-prev.x)*d/distance, z: prev.z+(z-prev.z)*d/distance });
          }
        }
        if (!path.length) path.push({x,z});
        if (path.length > segments+1) path.length = segments+1;
        const strength = THREE.MathUtils.smoothstep(c.v,10,54)*wet;
        const extent = Math.min(segments, path.length-1);
        const remainder = Math.hypot(path[0].x - x, path[0].z - z);
        for (let i=0; i<extent && count<cap; i++) {
          const from = i ? path[i-1] : { x,z }, to = path[i+1];
          const d = Math.hypot(from.x-to.x, from.z-to.z);
          if (d < 0.001) continue;
          const tx = (from.x-to.x)/d, tz = (from.z-to.z)/d;
          const distance = remainder + (i+0.5)*step;
          const age = distance / c.v;
          const fade = (1 - THREE.MathUtils.smoothstep(age,0.07,0.65)) * Math.max(0,1-distance/(step*(segments+1)))**2.4;
          if (fade <= 0) break;
          const radius = 0.51 + 5.8*age, height = 0.62 + 6.7*age;
          const opacity = strength * fade * (chase && c.id === selected ? 0.21 : 1);
          for (const side of [-1,1]) {
            const width = side*(0.82+2.1*age);
            const a = mesh.instanceMatrix.array, j = count*16;
            a[j] = tx*4.6; a[j+2] = tz*4.6; a[j+5] = height;
            a[j+8] = -tz*radius; a[j+10] = tx*radius;
            a[j+12] = (path[i].x+to.x)*0.5 - tz*width + 1.6*age;
            a[j+13] = 0.25 + 2.55*age;
            a[j+14] = (path[i].z+to.z)*0.5 + tx*width + 0.9*age;
            plume.setXYZ(count++, x, z, opacity);
          }
        }
      }
      for (const id of paths.keys()) if (!seen.has(id)) paths.delete(id);
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = plume.needsUpdate = true;
    },
    render(renderer, camera, width, height) {
      const saved = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      renderer.getClearColor(oldColor);
      buffer.setSize(Math.ceil(width/2), Math.ceil(height/2));
      pixel.set(1/buffer.width, 1/buffer.height);
      planes.set(camera.near, camera.far);
      inverseVP.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      try {
        renderer.setRenderTarget(buffer);
        renderer.setClearColor(0,0);
        renderer.render(scene,camera);
      } finally {
        renderer.setClearColor(oldColor,alpha);
        renderer.setRenderTarget(saved);
      }
    },
  };
}
