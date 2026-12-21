// Surface detail in the same car coordinates as uploaded liveries.
import * as THREE from "three";
import { LIV, prepTexture } from "./livery.js";

// Give cars without a custom skin a race number, engine cover graphics,
// inspection marks and a contrasting lower sill. Both sides read forwards.
export function raceTrim(car) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LIV.size;
  const ctx = canvas.getContext("2d");
  const number = String(car.num ?? (car.slot ?? 0)+1);
  const name = String(car.owner || car.name || "PITWALL").split("#")[0].toUpperCase().slice(0,15);
  const ink = "#10141b", white = "#f4f5ee";
  function label(text, x, y, h, w, color=white) {
    ctx.font = 'italic 900 '+h+'px "Arial Black", Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(1,h*0.075);
    ctx.strokeStyle = ink;
    ctx.strokeText(text,x,y,w);
    ctx.fillStyle = color;
    ctx.fillText(text,x,y,w);
  }
  for (const side of [1,-1]) {
    ctx.save();
    const row = side === 1 ? LIV.right : LIV.left;
    ctx.translate(LIV.ox + LIV.sc*(side === 1 ? -LIV.x0 : LIV.x1), row+LIV.sc*LIV.y1);
    ctx.save();
    ctx.scale(side,1);
    for (const [offset,color] of [[0,white],[3,ink]]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-315,-97+offset); ctx.lineTo(-109,-52+offset);
      ctx.lineTo(70,-59+offset); ctx.lineTo(240,-22+offset);
      ctx.lineTo(-315,-10); ctx.fill();
    }
    // A satin sweep over the cooling outlets and a narrow contrasting
    // stroke follow the engine cover down onto the rear shoulder.
    ctx.beginPath();
    ctx.moveTo(-299,-127); ctx.lineTo(-79,-170); ctx.lineTo(-100,-150);
    ctx.quadraticCurveTo(-142,-107,-247,-97); ctx.lineTo(-293,-102); ctx.closePath();
    ctx.fillStyle = "rgba(14,18,24,.87)"; ctx.fill();
    ctx.lineWidth = 1.8; ctx.strokeStyle = "#d9e0e3"; ctx.stroke();
    for (let k=0;k<6;k++) {
      ctx.fillStyle = k%2 ? "#f4f5ee" : "#949499";
      ctx.fillRect(-104+3*k,-142-3*k,2,8);
    }
    // Access panels, quick-release fasteners and scrutineering labels.
    ctx.strokeStyle = "rgba(9,11,16,.65)";
    ctx.lineWidth = 1.2;
    for (const x of [-174,-50,64,172]) {
      ctx.beginPath(); ctx.moveTo(x,-35); ctx.lineTo(x-12,-96);
      ctx.lineTo(x+3,-120); ctx.stroke();
      for (const y of [-95,-65,-43]) {
        const u = x+(y+35)*0.19;
        ctx.fillStyle = ink; ctx.fillRect(u-1.6,y-1.6,3.2,3.2);
        ctx.fillStyle = "#b8b8b4"; ctx.fillRect(u-1,y-1,1.5,1.5);
      }
    }
    ctx.fillStyle = "#efbb27"; ctx.fillRect(75,-91,12,9);
    ctx.fillStyle = ink; ctx.fillRect(76,-88,10,2);
    ctx.restore();
    label(number,-150*side,-132,38,62);
    label(name,-83*side,-86,32,146);
    label("PITWALL", -64*side,-38,14,96);
    label("RACING",36*side,-89,12,51);

    label("NOVA", 116*side,-77,12,51);
    ctx.restore();
  }
  ctx.translate(LIV.ox - LIV.x0*LIV.sc, LIV.top - LIV.z0*LIV.sc);
  for (const side of [-1,1]) {
    ctx.save();
    ctx.translate(-102,side*105);
    ctx.rotate(side < 0 ? Math.PI : 0);
    label(name,0,0,29,155);
    ctx.restore();
    ctx.fillStyle = ink;
    ctx.fillRect(120,side*20,244,2);
  }
  ctx.rotate(Math.PI/2);
  label(number,0,-282,50,41);
  label("NOVA",0,-232,14,43);
  // Pinstripes wrap over the stacked wing elements without duplicating
  // lettering on the lower plane.
  for (const side of [-1,1]) {
    ctx.fillStyle = ink; ctx.fillRect(side*75-11,379,22,110);
    ctx.fillStyle = white; ctx.fillRect(side*75-3,379,6,110);
  }
  return prepTexture(new THREE.CanvasTexture(canvas));
}

// Build the droplet profile in millimetres, then differentiate it in the
// screen-space tangent frame. Fade subpixel features to roughness instead of
// allowing them to sparkle across the whole car on long lenses.
export function weatherPaint(shader, noise, lights) {
  Object.assign(shader.uniforms,lights);
  shader.fragmentShader = noise + `
    uniform vec4 bankCenter[8];
    uniform vec2 bankAxis[8];
    // Trace the wet coat's reflection against the actual rectangular
    // arrays. Broaden their edges by the pixel footprint and surface
    // roughness, conserving energy as a panel shrinks in the distance.
    float panelReflection(vec3 start, vec3 dir, float spread) {
      float light = 0.0;
      for (int i=0; i<8; i++) {
        vec2 u = bankAxis[i];
        vec3 n = vec3(-0.847*u.y,-0.531,0.847*u.x);
        vec3 delta = bankCenter[i].xyz-start;
        float incidence = -dot(dir,n);
        if (incidence <= 0.06 || bankCenter[i].w==0.0) continue;
        float t = -dot(delta,n)/incidence;
        if (t <= 0.0) continue;
        vec3 hit = t*dir-delta;
        vec2 offset = abs(vec2(dot(hit.xz,u),dot(hit,cross(n,vec3(u.x,0.0,u.y)))));
        vec2 radius = vec2(2.22,0.63);
        vec2 width = max(vec2(0.025),t*spread/vec2(1.0,incidence));
        vec2 profile = 1.0-smoothstep(radius-width,radius+width,offset);
        vec2 weight = profile*min(vec2(1.0),radius/width);
        light += weight.x*weight.y*bankCenter[i].w;
      }
      return light;
    }
  ` + shader.fragmentShader
    .replace("#include <roughnessmap_fragment>", `
      #include <roughnessmap_fragment>
      vec3 panel = vLivP;
      vec2 skin = vec2(panel.x+panel.z*0.31, panel.y+abs(panel.z)*0.76);
      float wash = vn(skin*vec2(4.6,40.0)+vn(skin*14.0)*0.62);
      float wheelMist = (1.0-smoothstep(0.17,0.78,panel.y))*smoothstep(0.18,0.72,abs(panel.z));
      float rivulet = smoothstep(0.68,0.85,wash)*wheelMist;
      float footprint = max(0.00001,length(fwidth(panel)));
      float streaks = vn(skin*vec2(5.0,85.0)) * 0.6 + vn(skin*vec2(18.0,205.0))*0.4;
      float grime = (1.0-smoothstep(0.14,0.82,panel.y)) * (0.26+1.02*streaks);
      float chips = smoothstep(0.68,0.91,vn(skin*165.0))*(1.0-smoothstep(0.004,0.018,footprint));
      float dirt = clamp(grime*0.55 + chips*(0.39+grime)+rivulet*0.48,0.0,0.88);
      float pinholes = smoothstep(0.75,0.96,vn(skin*57.0+streaks*0.43));
      dirt += (1.0-dirt)*pinholes*(0.24+0.65*wheelMist);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.047,0.036,0.029),dirt);
      vec2 grid = skin*vec2(64.0,98.0);
      vec2 id = floor(grid);
      vec2 point = fract(grid)-0.5 + (vec2(h21(id),h21(id+19.7))-0.5)*0.34;
      float bead = max(0.0, 1.0-dot(point,point)*mix(10.0,48.0,h21(id-2.1)));
      float film = paintWet*(1.0-smoothstep(0.001,0.009,footprint));
      float relief = (bead*bead*0.0011 + (streaks-0.5)*0.00021)*film
        + (wash-0.5)*0.00042*paintWet*(1.0-smoothstep(0.006,0.02,footprint));
      float weave = sin(1380.0*(skin.x+skin.y))*sin(1380.0*(skin.x-skin.y));
      diffuseColor.rgb *= 1.0+0.3*weave*carbon*(1.0-smoothstep(0.0006,0.003,footprint));
    `)
    .replace("#include <lights_physical_fragment>", `
      metalnessFactor *= 0.73*(1.0-dirt);
      roughnessFactor = clamp(roughnessFactor + dirt*0.22 + (streaks-0.5)*0.14,0.14,0.89);
      #include <lights_physical_fragment>
    `)
    .replace("#include <lights_fragment_begin>", `
      vec3 dxP = dFdx(-vViewPosition), dyP = dFdy(-vViewPosition);
      vec3 du = cross(dyP,clearcoatNormal), dv = cross(clearcoatNormal,dxP);
      float jac = dot(dxP,du);
      vec3 slope = sign(jac)*(dFdx(relief)*du+dFdy(relief)*dv)/max(abs(jac),1e-10);
      clearcoatNormal = normalize(clearcoatNormal-slope);
      material.clearcoatRoughness = clamp(0.082+0.075*streaks+0.17*dirt-0.065*film*bead,0.05,0.41);
      material.clearcoat *= (1.0-0.6*dirt)*(0.69+0.31*paintWet);
      #include <lights_fragment_begin>
    `)
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
      vec3 viewRay = -normalize(vViewPosition);
      vec3 mirrorDir = reflect(viewRay,clearcoatNormal)*mat3(viewMatrix);
      vec3 worldPoint = cameraPosition - vViewPosition*mat3(viewMatrix);
      float spread = max(0.6*material.clearcoatRoughness*material.clearcoatRoughness,
        min(0.13,0.36*length(fwidth(mirrorDir))));
      float bank = panelReflection(worldPoint,mirrorDir,spread);
      float fresnel = 0.04+0.96*pow(1.0-clamp(-dot(viewRay,clearcoatNormal),0.0,1.0),5.0);
      clearcoatSpecularDirect += vec3(24.0,24.5,25.0)*bank*fresnel;
    `);
}

// Contact patch vibration in road coordinates. The suspension rings briefly
// after leaving a kerb. The onboard camera takes the same motion as the tub.
export function suspension(m, car, dt) {
  for (const cover of m.covers) cover.visible = m.lod < 2 && !m.xrayK;
  const speed = Math.min(1,(car.v || 0)/72);
  m.travel = ((m.travel || 0)+dt*(car.v || 0))%4096;
  m.bump = Math.max((m.bump || 0)*Math.exp(-dt*12), car.surf === "kerb" ? 1 : car.surf === "grass" ? 1.3 : 0);
  const t = m.travel, amplitude = speed*(0.004+0.016*m.bump);
  m.bounce = amplitude*(Math.sin(t*0.81)+0.44*Math.sin(t*1.73));
  m.body.position.y = m.heave + m.bounce;
  m.body.rotation.z += amplitude*0.52*Math.sin(t*0.81+1.2);
  m.body.rotation.x += amplitude*0.68*Math.sin(t*1.24);
}

function helmet({ helmet, pal }) {
  helmet.onBeforeCompile = shader => {
    shader.uniforms.trim = {value:pal.secondary};
    shader.vertexShader = "varying vec3 shell;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n shell=position;");
    shader.fragmentShader = "uniform vec3 trim; varying vec3 shell;\n"+shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float line = abs(shell.z)+0.014*sin(14.0*shell.x+shell.y*24.0);
        float stripe = 1.0-smoothstep(0.022,0.024,abs(line-0.056));
        diffuseColor.rgb = mix(diffuseColor.rgb,trim,stripe);
        float piping = 1.0-smoothstep(0.002,0.003,abs(abs(line-0.056)-0.023));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.012,0.014,0.018),piping);`);
  };
}

// The visibility bake stores the sky contribution at each original vertex
// before the NOVA loader merges draw calls. Reject stale meshes as a whole.
export function visibilityData(buffer) {
  const view = new DataView(buffer);
  let cursor = 0;
  function read() {
    const value = view.getUint32(cursor,true);
    cursor += 4;
    return value;
  }
  const levels = [];
  for (let i=0; i<3; i++) {
    const count = read();
    if (!count || count>2048) throw new Error("Invalid visibility mesh count");
    const sizes = Array.from({length:count},read);
    levels.push(sizes.map(n=>{
      const slice = new Uint8Array(buffer,cursor,n);
      cursor += n;
      return slice;
    }));
  }
  if (cursor !== buffer.byteLength) throw new Error("Invalid visibility data size");
  return {
    apply(root,lod) {
      const meshes = [], data = levels[lod];
      root.traverse(o=>{ if (o.isMesh) meshes.push(o.geometry); });
      if (meshes.length !== data.length || meshes.some((g,i)=>g.attributes.position.count!==data[i].length)) return;
      meshes.forEach((g,i)=>g.setAttribute("skyAccess", new THREE.BufferAttribute(data[i],1,true)));
    },
  };
}

export async function loadVisibility() {
  try {
    const r = await fetch("/assets/car_nova_visibility.bin");
    if (!r.ok) throw new Error(r.statusText);
    return visibilityData(await r.arrayBuffer());
  } catch (e) {
    console.warn("NOVA visibility unavailable",e);
    return null;
  }
}

const shaded = new WeakSet();
export function shade(material) {
  if (shaded.has(material)) return material;
  shaded.add(material);
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => "night-visibility-"+key;
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this,shader,renderer);
    shader.vertexShader = "attribute float skyAccess; varying float visibility;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n visibility=skyAccess;");
    shader.fragmentShader = "varying float visibility;\n"+shader.fragmentShader
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        float access = clamp(visibility*1.24,0.0,1.0);
        float keyVisibility = mix(0.26,1.0,smoothstep(0.0,0.72,access));
        reflectedLight.directDiffuse *= keyVisibility;
        reflectedLight.directSpecular *= keyVisibility;
        reflectedLight.indirectDiffuse *= 0.095+0.905*access;
        reflectedLight.indirectSpecular *= 0.06+0.94*access*access;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= 0.1+0.9*access;
          clearcoatSpecularDirect *= keyVisibility;
        #endif`);
  };
  return material;
}

// A recessed, turned carbon disc follows the existing spin and steering
// pivots. The outer lip sits just inside the tyre bead on each axle.
let cover;
function wheelDisc() {
  const profile = [[0.015,-0.008],[0.037,-0.008],[0.04,0.007],[0.062,0.007],
    [0.067,-0.002],[0.17,0.004],[0.202,0.006],[0.212,-0.002],[0.224,0.001],[0.23,-0.004]];
  const g = new THREE.LatheGeometry(profile.map(([r,d])=>new THREE.Vector2(r,d)),64).rotateX(Math.PI/2);
  const material = new THREE.MeshStandardMaterial({ color:0x29292b, metalness:0.36, roughness:0.43, side:THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 hub;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n hub=position.xy;");
    shader.fragmentShader = "varying vec2 hub;\n"+shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float r = length(hub);
        float lip = smoothstep(0.21,0.222,r)+1.0-smoothstep(0.037,0.043,r);
        float lathe = sin(r*770.0)*(1.0-smoothstep(0.001,0.006,fwidth(r)));
        diffuseColor.rgb *= 0.72+0.1*lathe+3.1*lip;
      `);
  };
  return new THREE.Mesh(g,material);
}
export function detailRig(m) {
  if (m.trim) {
    // Keep bright complementary accents small on the default paint job.
    // Custom liveries use the same underlying palette as the garage.
    m.mats.pal.secondary.lerp(new THREE.Color(0x202530),0.78);
    m.mats.accent.color.copy(m.mats.pal.secondary);
  }
  helmet(m.mats);
  cover ??= wheelDisc();
  m.covers = m.wheels.map(w=>{
    const disc = cover.clone(), side = w.k.endsWith("R") ? 1 : -1;
    disc.position.z = side*(w.front ? 0.159 : 0.205);
    if (side<0) disc.rotation.y = Math.PI;
    w.spin.add(disc);
    return disc;
  });
  // At speed the printed sidewall band blends into the rubber.
  m.mats.stripe.emissiveIntensity = 0;
  m.mats.stripe.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb *= 0.34;
    `);
  };
}
