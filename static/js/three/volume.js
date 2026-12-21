// Each tyre deposits overlapping lobes along its actual path. March only
// the interval inside each lobe and in front of opaque depth. Integrate
// extinction per sample, compositing the lobes from back to front.
import * as THREE from "three";

// Periodic trilinear vector field, shared by every wake. Two channels bend
// the flow, the other two modulate density at different spatial scales.
function turbulence() {
  const n = 64, data = new Uint8Array(n*n*n*4);
  let seed = 72931;
  for (let i=0; i<data.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const tex = new THREE.Data3DTexture(data,n,n,n);
  tex.format = THREE.RGBAFormat;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapR = tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const vertex = `
  uniform vec4 flood[4];
  attribute vec3 plume;
  varying vec3 exitPoint, eye, lamp, illumination, segment;
  varying float density, exitDepth;
  void main() {
    mat3 axes = mat3(instanceMatrix);
    vec3 center = instanceMatrix[3].xyz;
    vec3 ray = center - cameraPosition;
    eye = (-ray * axes) / vec3(dot(axes[0],axes[0]), dot(axes[1],axes[1]), dot(axes[2],axes[2]));
    exitPoint = position;
    segment = ray + axes*position;
    lamp = vec3(plume.x,0.38,plume.y);
    density = plume.z;
    vec3 direction = ray / max(length(ray),0.001);
    float backlight = 0.0;
    for (int i = 0; i < 4; i++) {
      vec3 light = flood[i].xyz - center;
      float mu = dot(direction, normalize(light));
      // Henyey-Greenstein forward scattering with a diffuse fill.
      float phase = 0.6975 * pow(max(0.22,1.3025-1.1*mu),-1.5);
      backlight += (0.3+phase) * flood[i].w / (100.0+dot(light,light));
    }
    illumination = vec3(0.08,0.105,0.14) + vec3(0.95,0.97,1.0)*backlight;
    illumination = mix(illumination,vec3(0.05,0.065,0.09),smoothstep(80.0,220.0,length(ray)));
    vec4 view = viewMatrix * vec4(axes*position+center,1.0);
    exitDepth = -view.z;
    gl_Position = projectionMatrix * view;
  }`;

const fragment = `
  uniform sampler2D depthMap;
  uniform highp sampler3D flow;
  uniform vec2 planes, pixel;
  uniform float time;
  varying vec3 exitPoint, eye, lamp, illumination, segment;
  varying float density, exitDepth;
  void main() {
    float z = texture2D(depthMap,gl_FragCoord.xy*pixel).x;
    float depth = planes.x * planes.y / mix(planes.y,planes.x,z);
    vec3 ray = exitPoint-eye;
    float len = max(length(ray),0.0001);
    ray /= len;
    float mid = -dot(eye,ray);
    vec3 closest = eye + ray * mid;
    float radius2 = 1.0-dot(closest,closest);
    if (radius2 <= 0.0) discard;
    float radius = sqrt(radius2);
    float a = max(-radius, -mid);
    float b = min(radius, len*depth/exitDepth-mid);
    if (a >= b) discard;

    vec3 axis = segment / len;
    // A faint, old lobe spans several neighbours. It needs fewer
    // samples than the dense core directly behind the contact patch.
    int samples = density < 0.072 ? 3 : 6;
    float ds = (b-a) / float(samples);
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584))+time*3.1));
    float t = b - (0.16+0.68*jitter)*ds;
    float pathLength = density*ds*min(length(axis),3.8);
    vec4 sum = vec4(0.0);
    for (int i=0; i<samples; i++, t-=ds) {
      vec3 p = cameraPosition + axis*(mid+t);
      // Ascending eddies get carried downwind. Sample in world space so
      // newly deposited lobes join the existing turbulence without a seam.
      vec3 q = p - vec3(1.6,1.4,0.9)*time;
      vec4 curl = textureLod(flow,q*(0.9/64.0),0.0)-0.5;
      vec3 twisted = q + curl.yzx*0.52;
      vec4 fine = textureLod(flow,twisted*(3.6/64.0),0.0)-0.5;
      float grit = textureLod(flow,(twisted+fine.zyw*0.1)*(12.0/64.0),0.0).x-0.5;
      float mass = max(0.0,0.84+2.2*curl.w+1.8*fine.x+1.3*grit);
      float shell = max(0.0,radius2-t*t);
      float tau = mass*shell*shell;
      // Shadow the dense core and keep the sunward edges silver. The red
      // lamp is a local source inside the volume, attenuated by the water.
      float shade = (0.56+0.44*smoothstep(0.0,1.8,p.y))/(1.0+0.46*tau);
      vec3 d = p-lamp;
      float r2 = dot(d,d);
      vec3 scatter = illumination*shade + vec3(1.64,0.012,0.003)/(0.40+r2*(1.0+0.18*r2));
      sum = mix(sum,vec4(scatter,1.0),1.0-exp(-tau*pathLength));
    }
    gl_FragColor = sum;
  }`;

const segments = 16;
export function sprayVolume(depth, time) {
  const cap = 32 * segments * 2;
  const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  // Circumscribe the analytic sphere with a tight hull. The coarsest
  // triangles of this subdivided icosahedron have an inradius of 0.934.
  const geometry = new THREE.IcosahedronGeometry(1.075,1);
  const plume = new THREE.InstancedBufferAttribute(new Float32Array(cap*3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("plume", plume);
  const flood = Array.from({length:4}, () => new THREE.Vector4());
  const planes = new THREE.Vector2(), pixel = new THREE.Vector2();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
    uniforms: { depthMap: { value: depth }, flow: { value: turbulence() }, time,
      flood: { value: flood }, planes: { value: planes }, pixel: { value: pixel } },
    vertexShader: vertex, fragmentShader: fragment,
    side: THREE.BackSide, depthWrite: false, depthTest: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  }), cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  // A rear lamp in a distant wake must not tint the water in front of
  // another car. Sort by lobe centre, reusing the staging buffers.
  const transforms = mesh.instanceMatrix.array.slice();
  const sources = new Float32Array(cap*3), distances = new Float32Array(cap);
  const order = [];
  const paths = new Map(), oldColor = new THREE.Color();
  return {
    mesh, texture: buffer.texture,
    reset() { paths.clear(); },
    update(cars, camera, wet, lights, selected, chase) {
      lights.forEach((l,i) => flood[i].set(l.position.x,l.position.y,l.position.z,l.intensity*0.089));
      let count = 0;
      const seen = new Set(), now = time.value;
      for (const c of cars) {
        if (wet < 0.06 || (c.x-camera.position.x)**2+(c.y+camera.position.z)**2 > 210**2) continue;
        const x = c.x - 2.26*Math.cos(c.h), z = -c.y + 2.26*Math.sin(c.h);
        const speed = c.v || 0;
        const head = { x,z, time: now, strength: THREE.MathUtils.smoothstep(speed,9,58)*wet };
        let path = paths.get(c.id);
        if (!path && speed < 10) continue;
        seen.add(c.id);
        if (!path) paths.set(c.id, path = []);
        const prev = path[0], step = 3;
        // Interpolate emission time and strength too. Braking cannot
        // instantly shrink a cloud that the car left behind at full speed.
        if (prev) {
          const distance = Math.hypot(x-prev.x,z-prev.z);
          if (distance > 18 || now < prev.time || now-prev.time > 1.2) path.length = 0;
          else for (let d = step; d <= distance; d += step) {
            const f = d/distance;
            path.unshift({ x: prev.x+(x-prev.x)*f, z: prev.z+(z-prev.z)*f,
              time: prev.time+(now-prev.time)*f, strength: prev.strength+(head.strength-prev.strength)*f });
          }
        }
        if (!path.length) path.push(head);
        if (path.length > segments+1) path.length = segments+1;
        for (let i=0; i<path.length-1 && count<cap; i++) {
          const from = i ? path[i-1] : head, at = path[i], to = path[i+1];
          const d = Math.hypot(from.x-to.x, from.z-to.z);
          if (d < 0.001) continue;
          const tx = (from.x-to.x)/d, tz = (from.z-to.z)/d;
          const age = now - (at.time+to.time)*0.5;
          if (age > 1.05) break;
          const fade = (1-THREE.MathUtils.smoothstep(age,0.48,1.05)) *
            (1-THREE.MathUtils.smoothstep(i,10,16));
          const radius = 0.42 + 6.3*age, height = 0.43 + 8.6*age - 3*age*age;
          const opacity = at.strength * fade * (chase && c.id === selected ? 0.095 : 0.82) /
            (1+6.4*age+42*age*age);
          if (opacity < 0.001) continue;
          for (const side of [-1,1]) {
            const width = side*(0.82+2.1*age);
            const a = transforms, j = count*16;
            const length = i ? 4.7 : 3.1 + 0.5*d;
            a[j] = tx*length; a[j+2] = tz*length; a[j+5] = height;
            a[j+8] = -tz*radius; a[j+10] = tx*radius;
            a[j+12] = (at.x+to.x)*0.5 - tz*width + 1.6*age;
            a[j+13] = 0.19 + 3.7*age;
            a[j+14] = (at.z+to.z)*0.5 + tx*width + 0.9*age;
            distances[count] = (a[j+12]-camera.position.x)**2 + (a[j+13]-camera.position.y)**2 +
              (a[j+14]-camera.position.z)**2;
            sources[count*3] = x;
            sources[count*3+1] = z;
            sources[count*3+2] = opacity;
            order[count] = count;
            count++;
          }
        }
      }
      for (const id of paths.keys()) if (!seen.has(id)) paths.delete(id);
      order.length = count;
      order.sort((a,b) => distances[b]-distances[a]);
      for (let i=0; i<count; i++) {
        const k = order[i], j = k*3;
        for (let l=0; l<16; l++) mesh.instanceMatrix.array[i*16+l] = transforms[k*16+l];
        plume.setXYZ(i,sources[j],sources[j+1],sources[j+2]);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = plume.needsUpdate = true;
    },
    render(renderer, camera, width, height) {
      const saved = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
      renderer.getClearColor(oldColor);
      buffer.setSize(Math.ceil(width/2), Math.ceil(height/2));
      pixel.set(1/buffer.width, 1/buffer.height);
      planes.set(camera.near, camera.far);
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

// Dense jets of individually resolved drops close to the tyres. Render a
// short exposed line per drop in one draw. The GPU integrates linear drag
// and gravity from the wheel's earlier position. Beyond the first few
// metres the coarser, longer-lived path volumes take over.
export function tyreJets(scene, time, mobile, wheels) {
  const capacity = mobile ? 4 : 12, perWheel = mobile ? 430 : 2400;
  const geometry = new THREE.InstancedBufferGeometry();
  const seeds = new Float32Array(4*perWheel*2*3);
  for (let i=0; i<4*perWheel; i++) {
    const phase = Math.random(), wheel = i%4;
    for (let j=0; j<2; j++) seeds.set([phase,wheel,j-0.5],i*6+j*3);
  }
  geometry.setAttribute("position",new THREE.BufferAttribute(seeds,3));
  const source = new THREE.InstancedBufferAttribute(new Float32Array(4*capacity),4).setUsage(THREE.DynamicDrawUsage);
  const spray = new THREE.InstancedBufferAttribute(new Float32Array(3*capacity),3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("source",source);
  geometry.setAttribute("spray",spray);
  const mat = new THREE.ShaderMaterial({
    uniforms: { time, axles: { value:new THREE.Vector4(wheels.F[0],wheels.R[0],wheels.F[2],wheels.R[2]) } },
    vertexShader: `
      uniform float time;
      uniform vec4 axles;
      attribute vec4 source;
      attribute vec3 spray;
      varying vec4 scatter;
      void main() {
        float seed = position.x;
        vec4 rand = fract(seed*vec4(37.122,139.412,247.49,501.89));
        float rear = step(1.5,position.y);
        float side = mod(position.y,2.0)*2.0-1.0;
        float v = spray.x;
        float power = spray.y * mix(0.50,1.0,rear);
        float age = fract(seed+time*5.5)*0.1818;
        float drag = 4.7+rand.z*8.4;
        float travel = (1.0-exp(-age*drag))/drag;
        float outward = (rand.y-0.18)*(5.1+spray.z*5.0);
        float rise = (1.0+rand.x*rand.x*9.4)*power;
        float forward = v*(0.12+0.44*rand.w);
        float x = mix(axles.x,axles.y,rear)-0.12-v*age+forward*travel;
        float z = side*(mix(axles.z,axles.w,rear)+(rand.z-0.5)*0.25+outward*travel);
        float y = 0.06+(rise+9.81/drag)*travel-9.81*age/drag;
        vec2 right = vec2(-source.w,source.z);
        vec2 p = source.xy+source.zw*x+right*z;
        vec2 velocity = source.zw*(forward-v)+right*side*outward;
        float t = position.z*0.0013;
        vec4 eye = viewMatrix*vec4(p.x+t*velocity.x,y+t*rise,p.y+t*velocity.y,1.0);
        float highlight = pow(rand.z,8.0);
        float alpha = power*(0.09+0.36*highlight)*(1.0-smoothstep(0.045,0.18,age))
          *smoothstep(0.0,0.09,y)*(1.0-smoothstep(32.0,108.0,length(eye.xyz)));
        vec3 light = vec3(0.76,0.83,0.92)*(0.48+highlight*2.4);
        light += vec3(1.5,0.015,0.0)*rear*exp(-age*24.0);
        scatter = vec4(light,alpha);
        gl_Position = projectionMatrix*eye;
      }`,
    fragmentShader: "varying vec4 scatter; void main(){ gl_FragColor = scatter; }",
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  });
  const lines = new THREE.LineSegments(geometry,mat);
  lines.frustumCulled = false;
  lines.renderOrder = 3;
  lines.userData.noAO = true;
  scene.add(lines);
  return (nearby, wet, water) => {
    let n=0;
    for (const {c} of nearby) {
      if (n===capacity || wet<0.06) break;
      if (!(c.v>12)) continue;
      source.setXYZW(n,c.x,-c.y,Math.cos(c.h),-Math.sin(c.h));
      spray.setXYZ(n++,c.v,wet*THREE.MathUtils.smoothstep(c.v,12,66),water(c.x,-c.y,wet,0.5,true));
    }
    geometry.instanceCount = n;
    lines.visible = n>0;
    source.needsUpdate = spray.needsUpdate = true;
  };
}
