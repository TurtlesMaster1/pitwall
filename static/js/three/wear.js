// Surface detail shared by the NOVA race cars. All masks are evaluated in
// car space. Neither a camera cut nor a LOD transition moves a paint chip.
import * as THREE from "three";

let rubber, lettering;

// Store the sparse impacts in a mipmapped texture. Step functions over
// fractal noise alias badly on a long lens. R = rubber transfer, G = cuts
// through paint, B = dry grit. Randomise projection per car, not per frame.
function transferMap() {
  if (rubber) return rubber;
  const n = 512, pixels = new Uint8Array(n*n*4);
  let seed = 9135;
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296);
  function dab(x,y,r,stretch,angle,channel,strength) {
    const length = Math.ceil(r*stretch), width = Math.ceil(r+length*Math.abs(angle));
    for (let i=-length; i<=length; i++) for (let j=-width; j<=width; j++) {
      const u = i/(r*stretch), v = (j-i*angle)/r;
      const w = Math.min(1,1.7*(1-u*u-v*v));
      if (w<=0) continue;
      const p = 4*(((y+j)&511)*n + ((x+i)&511)) + channel;
      pixels[p] = Math.max(pixels[p],255*w*strength);
    }
  }
  for (let i=0; i<2950; i++) {
    const x = random()*n, y = random()*n;
    const radius = 0.65+Math.pow(random(),5)*2.55;
    const slope = (random()-0.54)*0.36;
    dab(x,y,radius,1+random()*1.5,slope,0,0.53+random()*0.47);
    // Short tails and satellite marks follow the shear over the panel.
    if (radius>1.7) for (let k=0;k<5;k++) {
      const d = radius*(0.5+random()*6);
      dab(x-d,y-d*slope+random()*5-2.5,0.74+random(),1+random()*3,slope,0,random()*0.83);
    }
  }
  for (let i=0;i<215;i++) dab(random()*n,random()*n,0.7+random()*0.9,1+18*random(),(random()-0.5)*0.21,1,0.3+random()*0.7);
  for (let i=0;i<8000;i++) dab(random()*n,random()*n,0.7+random(),1+random(),0,2,random());
  // The fourth channel holds the small-scale, isotropic part of the
  // surface relief. Mip filtering removes it as the car recedes.
  for (let i=3;i<pixels.length;i+=4) pixels[i]=255*random();
  rubber = new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
  rubber.wrapS = rubber.wrapT = THREE.RepeatWrapping;
  rubber.generateMipmaps = true;
  rubber.magFilter = THREE.LinearFilter;
  rubber.minFilter = THREE.LinearMipmapLinearFilter;
  rubber.anisotropy = 4;
  rubber.needsUpdate = true;
  return rubber;
}

export function layer(material, name, apply) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => name+"-"+key;
  material.onBeforeCompile = function(shader, renderer) {
    compile.call(this,shader,renderer);
    apply(shader);
  };
}

// Parameterise the halo by distance along the tube and angle about its
// tangent. Both eyes of a camera facing forward see upright lettering.
const haloTrim=`
  vec3 p=bodyPoint;
  if (p.x > -0.327 && p.x < 0.815 && p.y>0.692 && (p.x > -0.205 || abs(p.z)>0.249)) {
    float arc=p.x-0.49*abs(p.z);
    float edge=abs(arc-0.305);
    float fade=smoothstep(0.69,0.731,p.y);
    vec3 colour=mix(vec3(0.014,0.016,0.019),diffuseColor.rgb,0.18);
    if(edge<0.021) colour=diffuseColor.rgb;
    if(abs(edge-0.023)<0.003) colour=vec3(0.56);
    // Keep the upright and its two junctions in satin carbon.
    float facing=dot(pn.xz,normalize(vec2(0.25+1.22*p.x,sign(p.z)+0.001)));
    float angle=atan(-facing,pn.y);
    // Joint collars with a narrow anodised edge and exposed fasteners.
    float band=abs(arc+0.22);
    if (band<0.021) colour=vec3(0.027);
    if (abs(band-0.02)<0.002) colour=vec3(0.32);
    float screw=length(vec2(band,(angle-0.85)*0.036));
    if(screw<0.006) colour=vec3(screw<0.003 ? 0.023 : 0.43);
    float u=sign(p.z)*(0.067-arc)*1100.0;
    float v=sign(p.z)*(angle-0.97)*31.0;
    if(abs(u)<255.0 && abs(v)<30.0) {
      vec2 mark=vec2(256.0,p.z<0.0?32.0:96.0)+vec2(u,v);
      vec4 decal=texture2D(chassisPrint,mark/vec2(512.0,128.0));
      colour=colour*(1.0-decal.a)+decal.rgb;
    }
    diffuseColor.rgb=mix(diffuseColor.rgb,colour,fade);
    carbon=max(carbon,0.76*fade);
  }
`;

export function bodySurface(shader, wear, print) {
  shader.uniforms.chassisPrint = {value:print};
  shader.uniforms.transfer = {value:transferMap()};
  shader.uniforms.stint = wear;
  shader.vertexShader="varying vec3 bodyPoint;\n"+shader.vertexShader
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nbodyPoint=position;");
  shader.fragmentShader = `
    uniform sampler2D transfer;
    uniform vec4 stint;
    uniform sampler2D chassisPrint;
    varying vec3 bodyPoint;
  ` + shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
    #include <roughnessmap_fragment>
    vec3 panel = vLivP;
    vec3 pn = normalize(vLivN);
    ${haloTrim}
    vec2 skin = vec2(panel.x+panel.z*0.28, panel.y+abs(panel.z)*0.8);
    float footprint = max(0.00001,length(fwidth(panel)));
    vec2 loc = skin+vec2(stint.w*1.61,stint.w);
    vec4 flecks = texture2D(transfer,loc*vec2(0.83,1.03));
    vec4 fineMarks = texture2D(transfer,loc*vec2(1.64,2.73)+0.41);
    // Airflow carries rubber from the front tyres towards the floor
    // fences, with less contamination high on the airbox.
    float floorDust = 1.0-smoothstep(0.07,0.54,panel.y);
    float exposed = smoothstep(0.04,0.91,pn.x);
    float flank = smoothstep(0.24,0.76,abs(panel.z))*(1.0-smoothstep(0.51,1.47,panel.x));
    float thrown = min(1.0,0.77*floorDust+0.58*flank+0.61*exposed);
    float wash = vn(loc*vec2(3.8,33.0)+vn(loc*12.0)*0.51);
    float streaks = 0.58*vn(loc*vec2(5.6,92.0))+0.42*vn(loc*vec2(21.0,253.0));
    float patina = 0.27+0.73*stint.x;
    float grime = (0.06+0.27*floorDust+0.15*thrown)*(0.24+1.32*streaks)*patina;
    float splats = max(flecks.r,fineMarks.r*0.73)*mix(0.35,1.52,thrown)*patina;
    float scrape = flecks.g*(0.14+floorDust*0.26+stint.y*0.92)+fineMarks.b*thrown*0.34;
    float dirt = clamp(grime+splats+0.11*thrown*wash*paintWet,0.0,0.94);
    vec3 deposit = mix(vec3(0.028,0.023,0.021),vec3(0.011,0.012,0.014),splats);
    diffuseColor.rgb = mix(diffuseColor.rgb,deposit,dirt);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.27,0.245,0.20),min(0.84,scrape*patina));
    // Wet paint has a discontinuous skin of water over the satin substrate.
    // Hide individual beads as their footprint falls below a pixel.
    vec2 grid = loc*vec2(76.0,118.0);
    vec2 id = floor(grid);
    vec2 point = fract(grid)-0.5+(vec2(h21(id),h21(id+19.7))-0.5)*0.38;
    float bead = max(0.0,1.0-dot(point,point)*mix(9.0,54.0,h21(id-2.1)));
    float film = paintWet*(1.0-smoothstep(0.001,0.009,footprint));
    float weave = sin(1370.0*(skin.x+skin.y))*sin(1370.0*(skin.x-skin.y));
    float thread = weave*carbon*(1.0-smoothstep(0.0006,0.003,footprint));
    diffuseColor.rgb *= 1.0+0.36*thread;
    // A dry wrap has fine peel and follows the tool marks on the panel.
    // Under a water film these small normal variations are less apparent.
    float peel = (flecks.a-0.5)*0.000108+(fineMarks.a-0.5)*0.000067;
    float tool = (wash-0.5)*0.00031+(streaks-0.5)*0.00016;
    float relief = (bead*bead*0.00098+(streaks-0.5)*0.00026)*film
      + ((peel+tool)*(1.0-0.4*paintWet)+0.0004*splats-0.00027*scrape+0.00007*thread)
        *(1.0-smoothstep(0.005,0.022,footprint));
  `);
}

// The underside of the front wing, endplates, mirror stalks and halo
// are separate materials. Give these the same satin base and edge pickup.
export function detailPanel(mat, wear, wet, wing, print) {
  const coat = mat.isMeshPhysicalMaterial;
  mat.roughness = coat ? 0.53 : 0.56;
  mat.metalness = coat ? 0.04 : 0.14;
  mat.envMapIntensity = 0.73;
  if (coat) { mat.clearcoat = 0.13; mat.clearcoatRoughness = 0.39; }
  layer(mat, print ? "flap" : wing ? "aero" : "panel", shader=>{
    if (print) shader.uniforms.chassisPrint = {value:print};
    shader.uniforms.transfer = {value:transferMap()};
    shader.uniforms.stint = wear;
    shader.uniforms.panelWet = wet;
    if (!wing) {
      shader.vertexShader = "varying vec3 panelPos;\n"+shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n panelPos = position;");
    }
    shader.fragmentShader = `
      uniform sampler2D transfer;
      uniform vec4 stint;
      uniform float panelWet;
      ${print ? "uniform sampler2D chassisPrint;" : ""}
      ${wing ? "" : "varying vec3 panelPos;"}
    ` + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 surfaceP = ${wing ? "vLivP" : "panelPos"};
        ${print ? `
        // Project in the rest pose so the print follows the moving flap.
        if(surfaceP.x< -2.53 && abs(surfaceP.z)<0.60 && abs(surfaceP.y-1.006)<0.086) {
          vec2 uv=vec2(0.5-surfaceP.z*0.83,0.75-(surfaceP.y-1.006)*2.85);
          vec4 ink=texture2D(chassisPrint,uv);
          diffuseColor.rgb=diffuseColor.rgb*(1.0-ink.a)+ink.rgb;
        }` : ""}
        vec2 along = vec2(surfaceP.x+0.23*surfaceP.z,surfaceP.y+0.78*surfaceP.z)+stint.w;
        vec3 marks = texture2D(transfer,along*1.13).rgb;
        float proximity = 1.0-smoothstep(0.12,0.79,surfaceP.y);
        float pickup = (0.36+0.64*stint.x)*(0.39+0.65*proximity);
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(0.016),pickup*min(0.94,marks.r+0.15));
        diffuseColor.rgb += (0.19*marks.g+0.09*marks.b)*pickup;
      `)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor += marks.r*0.2-panelWet*0.14;
      `)
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat += 0.24*panelWet;
          material.clearcoatRoughness -= 0.17*panelWet;
        #endif
      `);
  });
}

export function updateWear(m,c) {
  // Telemetry is already present in replays as well as live snapshots.
  const clamp = THREE.MathUtils.clamp;
  const wear = clamp(c.wear || 0,0,1);
  const exposure = 1-Math.exp(-0.067*(c.laps || 0)-0.025*(c.age || 0));
  m.stint.value.x = clamp(exposure+0.15*wear+(c.surf==="grass"?0.15:0),0,1);
  m.stint.value.y = clamp(c.dmg || 0,0,1);
  m.stint.value.z = wear;
  m.tyreMotion.value = clamp((c.v || 0)/60,0,1);
  // A local preview of rain may leave the field on slicks. Tyre changes
  // belong to the race, while the water film follows the displayed road.
  m.tread.value = c.tyre === "wet" ? 1 : c.tyre === "inter" ? 0.58 : 0;
}

// One unwrapped print for all four sidewalls. Its angular footprint widens
// with the distance the wheel rolls while the shutter is open.
function tyrePrint() {
  if (lettering) return lettering;
  const sheet = document.createElement("canvas");
  sheet.width = 2048; sheet.height = 64;
  const pen = sheet.getContext("2d");
  pen.fillStyle = "black"; pen.fillRect(0,0,2048,64);
  pen.fillStyle = "white";
  pen.textAlign = "center"; pen.textBaseline = "middle";
  for (let i=0;i<2;i++) {
    pen.save();
    pen.translate(1024*i+328,32);
    pen.scale(1.87,1);
    pen.font = "italic 900 49px Arial, sans-serif";
    pen.fillText(i ? "RACING" : "NOVA",0,2);
    pen.fillRect(-99,-21,198,2);
    pen.restore();
    pen.font = "bold 20px Arial, sans-serif";
    pen.fillText("PITWALL   •   R18",1024*i+783,30);
    for (let j=0;j<14;j++) pen.fillRect(1024*i+888+4*j,19,1+(j%3),20);
  }
  lettering = new THREE.CanvasTexture(sheet);
  lettering.wrapS = THREE.RepeatWrapping;
  lettering.anisotropy = 8;
  return lettering;
}

export function tyreMaterial(m, wet) {
  const mat = new THREE.MeshStandardMaterial({
    name:"Race rubber",color:0x29292c,roughness:0.78,envMapIntensity:0.8,
  });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,{
      wetRoad:wet, stint:m.stint, rotationBlur:m.tyreMotion, treadDepth:m.tread,
      ink:{value:tyrePrint()}, transfer:{value:transferMap()},
      compound:{value:m.mats.stripe.color},
    });
    shader.vertexShader = "varying vec3 tyrePos;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        tyrePos = position;
        // Match the contact patch in world space as the wheel spins.
        vec3 localUp = vec3(modelMatrix[0].y,modelMatrix[1].y,modelMatrix[2].y);
        float y = modelMatrix[3].y + dot(localUp,transformed);
        float squash = 1.0-smoothstep(0.0,0.13,y);
        transformed.z *= 1.0 + 0.042*squash;
        transformed -= localUp*min(y-0.0008,0.012*squash);
      `);
    shader.fragmentShader = `
      varying vec3 tyrePos;
      uniform float wetRoad, rotationBlur, treadDepth;
      uniform vec3 compound;
      uniform vec4 stint;
      uniform sampler2D transfer, ink;
      float rubberNoise(float x) {
        float i = floor(x), f = smoothstep(0.0,1.0,fract(x));
        vec2 pair = fract(43758.5453*sin(vec2(i,i+1.0)*17.71));
        return mix(pair.x,pair.y,f);
      }
    ` + shader.fragmentShader
    .replace("#include <color_fragment>", `#include <color_fragment>
      float r = length(tyrePos.xy), z = tyrePos.z;
      float tread = smoothstep(0.327,0.355,r);
      float a = atan(tyrePos.y,tyrePos.x);
      float angle = a*0.15915494;
      vec2 belt = vec2(angle*3.0,z*1.67+stint.w);
      vec4 grit = texture2D(transfer,belt);
      float grain = 1.0-smoothstep(0.002,0.018,fwidth(z));
      float spin = smoothstep(0.005,0.5,rotationBlur);
      float edge = smoothstep(0.088,0.157,abs(z));
      // Pick-up gathers at the shoulder. The loaded band polishes into
      // long tracks which remain visible when individual specks blur out.
      float line = z+stint.w*0.11;
      float polish = 0.53*rubberNoise(line*53.0)+0.47*mix(0.5,rubberNoise(line*346.0),grain);
      float scuff = mix(grit.a-0.5,0.0,spin);
      float pickup = smoothstep(0.24,0.81,grit.r+grit.b*0.4+0.18*edge);
      pickup = mix(pickup,0.027+0.098*edge,spin)*(0.21+0.79*stint.z);
      float letteringU = -sign(z)*angle+0.25;
      vec2 wrap = vec2(letteringU,(r-0.291)*20.8);
      float blur = 0.108*rotationBlur;
      vec2 dx = dFdx(wrap), dy = dFdy(wrap);
      dx.x += (dx.x<0.0 ? -1.0 : 1.0)*blur*0.22;
      if (r>0.291 && r<0.339) {
        float paint = 0.0;
        for (int j=-4; j<=4; j++) {
          paint += textureGrad(ink,wrap+vec2(float(j)*blur/9.0,0),dx,dy).r;
        }
        float rub = 1.0-0.72*grit.r*(1.0-spin)-0.24*stint.z;
        diffuseColor.rgb += (compound*0.31+0.024)*rub*paint/9.0;
      }
      float seam = abs(r-0.331);
      float lip = 1.0-smoothstep(0.001,0.002+fwidth(r),seam);
      float mould = 1.0-smoothstep(0.0004,0.0014+fwidth(r),min(abs(r-0.258),abs(r-0.341)));
      float breakup = 0.25*scuff+0.22*pickup+stint.z*(0.38*edge-0.23*polish);
      diffuseColor.rgb *= mix(0.84+0.18*lip+0.26*mould,0.77+0.84*polish,tread)*(1.0-wetRoad*0.26+breakup);
      diffuseColor.rgb += vec3(0.046,0.039,0.032)*pickup*tread;
      float channel = abs(fract(z*15.0)-0.5);
      float cut = abs(fract(a*8.91268+abs(z)*11.0)-0.5);
      float slash = mix(1.0-smoothstep(0.035,0.11,cut),0.145,spin);
      float grooves = (1.0-smoothstep(0.066*treadDepth,0.13*treadDepth+0.01,channel))+0.78*slash;
      grooves = min(1.0,grooves)*tread*treadDepth*(1.0-smoothstep(0.004,0.024,fwidth(z)));
      diffuseColor.rgb *= 1.0-0.84*grooves;
      float relief = tread*(0.00024*scuff+0.00057*pickup+0.00021*polish*grain-0.0027*grooves)
        + 0.00024*mould;
    `)
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      vec3 du = dFdx(-vViewPosition), dv = dFdy(-vViewPosition);
      vec3 u = cross(dv,normal), v = cross(normal,du);
      float jac = dot(du,u);
      vec3 slope = sign(jac)*(dFdx(relief)*u+dFdy(relief)*v)/max(abs(jac),1e-9);
      normal = normalize(normal-clamp(slope,vec3(-0.3),vec3(0.3)));
    `)
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      roughnessFactor -= tread*(0.24*polish+wetRoad*0.195+stint.z*0.057);
      roughnessFactor += 0.15*grooves+0.13*pickup;
    `);
  };
  return mat;
}
