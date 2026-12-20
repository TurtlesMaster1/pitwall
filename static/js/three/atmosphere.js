// Bake a periodic 64³ density field once. Only the finished volume crosses
// APIs, so the scene never has to read back a frame from the GPU.
import * as THREE from "three";

const densityShader = `
@group(0) @binding(0) var<storage, read_write> density: array<f32>;

fn hash(p: vec3u, mask: u32) -> f32 {
  let q = p & vec3u(mask);
  var n = q.x + q.y * 71u + q.z * 4919u;
  n = (n ^ (n >> 16u)) * 0x7feb352du;
  n = (n ^ (n >> 15u)) * 0x846ca68bu;
  return f32(n ^ (n >> 16u)) / 4294967296.0;
}
fn noise(p: vec3f, period: u32) -> f32 {
  let x = p * f32(period);
  let cell = vec3u(floor(x));
  let t = smoothstep(vec3f(0), vec3f(1), fract(x));
  var result = 0.0;
  for (var i = 0u; i < 8u; i++) {
    let corner = vec3u(i, i >> 1u, i >> 2u) & vec3u(1u);
    let w = mix(1.0 - t, t, vec3f(corner));
    result += hash(cell + corner, period - 1u) * w.x * w.y * w.z;
  }
  return result;
}
@compute @workgroup_size(4,4,4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3f(id) / 64.0;
  density[id.x + 64u * id.y + 4096u * id.z] =
    0.52 * noise(p,4u) + 0.27 * noise(p,8u) + 0.14 * noise(p,16u) + 0.07 * noise(p,32u);
}`;

async function bake(device) {
  const size = 64 ** 3 * 4;
  const module = device.createShaderModule({ code: densityShader });
  const pipeline = await device.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" } });
  const output = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const staging = device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  pass.setPipeline(pipeline);
  pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: output } }] }));
  pass.dispatchWorkgroups(16, 16, 16);
  pass.end();
  encoder.copyBufferToBuffer(output, 0, staging, 0, size);
  device.queue.submit([encoder.finish()]);
  await staging.mapAsync(GPUMapMode.READ);
  const data = Uint8Array.from(new Float32Array(staging.getMappedRange()), x => Math.round(x * 255));
  staging.unmap();
  return data;
}

export async function volumeClouds(clouds) {
  let device;
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) return;
    device = await adapter.requestDevice();
    const volume = new THREE.Data3DTexture(await bake(device), 64, 64, 64);
    volume.format = THREE.RedFormat;
    volume.minFilter = volume.magFilter = THREE.LinearFilter;
    volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
    volume.needsUpdate = true;
    const mat = clouds.material;
    mat.uniforms.field = { value: volume };
    mat.fragmentShader = `
      uniform highp sampler3D field;
      uniform float time, cover, stormAlpha;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.005 || stormAlpha < 0.001) discard;
        vec3 ray = d / (d.y + 0.08);
        vec3 origin = cameraPosition * 0.00018 + vec3(time * 0.002, 0.0, time * 0.0007);
        float trans = 1.0;
        vec3 light = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          float h = (float(i) + 0.5) / 12.0;
          vec3 p = origin + ray * (0.24 + h * 0.115);
          float detail = texture(field, p * 4.4).r;
          float n = texture(field, p).r * 0.69 + detail * 0.31;
          float mass = smoothstep(0.49 - cover * 0.20, 0.74 - cover * 0.20, n) * sin(h * 3.14159);
          float shade = texture(field, p + sunDir * 0.065).r;
          float opacity = 1.0 - exp(-mass * 0.9 / (0.45 + d.y));
          vec3 lit = mix(vec3(0.075,0.105,0.15), vec3(0.62,0.68,0.74),
                         smoothstep(0.18,0.78,0.94 - shade + h * 0.21 - mass * 0.22 - (detail - 0.5) * 0.46));
          light += trans * opacity * lit;
          trans *= 1.0 - opacity;
        }
        gl_FragColor = vec4(light / max(0.001,1.0 - trans),
          stormAlpha * (1.0 - trans) * smoothstep(0.005,0.19,d.y));
      }`;
    mat.needsUpdate = true;
  } catch (error) {
    console.warn("Using procedural WebGL clouds", error);
  } finally {
    device?.destroy();
  }
}
