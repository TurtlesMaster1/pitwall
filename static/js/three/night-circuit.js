// Broadcast-only circuit dressing. All positions derive from the same racing
// surface, barriers and pit exclusion map as the rest of the scene.
import * as THREE from "three";

export function kerbs(scene, track, strip, merge, noise, wet, nearPit) {
  const { centerline: cl, s, curvature, half_width: hw, kerb, length } = track;
  const n = cl.length, pieces = [];
  for (const sign of [-1,1]) {
    const mask = new Uint8Array(n);
    // Widen the painted run through entry and exit, with a clear apron
    // where the pit lane joins. Use the server's actual white-line edge.
    for (let i=0; i<n; i++) {
      if (Math.abs(curvature[i]) < 0.0038) continue;
      const apex = curvature[i]*sign > 0;
      for (let k=apex ? -3 : -6; k<=(apex ? 4 : 9); k++) mask[(i+k+n)%n] = 1;
    }
    const edge = sign > 0 ? track.left : track.right;
    for (let i=0; i<n; i++) if (nearPit(edge[i]) || nearPit(edge[(i+1)%n])) mask[i] = 0;
    const profile = [[0,0.02],[0.16,0.038],[0.81,0.067],[1,0.007]];
    for (let k=1; k<profile.length; k++) {
      const [u,y] = profile[k-1], [v,h] = profile[k];
      pieces.push(strip(cl,s,length,sign*(hw+u*kerb),sign*(hw+v*kerb),y,h,
        { mask, edge0: k === 1 ? edge : null }));
    }
  }
  const mat = new THREE.MeshStandardMaterial({ roughness:0.55 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.kerbWet = wet;
    shader.vertexShader = "varying vec2 kerbUV;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n kerbUV=uv;");
    shader.fragmentShader = noise+"varying vec2 kerbUV; uniform float kerbWet;\n"+shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 q = vec2(kerbUV.x,abs(kerbUV.y));
        float edge = abs(fract(q.x*0.33)-0.5);
        float w = clamp(fwidth(q.x)*0.22,0.001,0.22);
        float red = smoothstep(0.25-w,0.25+w,edge);
        float rib = abs(fract(q.x*2.64)-0.5);
        float seam = (1.0-smoothstep(0.01,0.085,rib))*(1.0-smoothstep(0.04,0.21,w));
        float wear = 0.5*vn(q*vec2(0.68,13.0))+0.3*vn(q*23.0)+0.2*vn(q*98.0);
        vec3 paint = mix(vec3(0.72,0.73,0.67),vec3(0.53,0.018,0.022),red);
        diffuseColor.rgb = mix(paint,vec3(0.089),smoothstep(0.54,0.83,wear))*(1.0-0.64*seam);
      `)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        roughnessFactor += 0.14*wear-0.38*kerbWet+0.23*seam;`);
  };
  const mesh = new THREE.Mesh(merge(pieces),mat);
  mesh.userData.cover = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

// Break up the repeating panels with expansion joints, rain streaks,
// recessed fixings, scuffed concrete and unbranded sections of Armco.
export function barrier(shader, noise) {
  shader.fragmentShader = noise+"\n"+shader.fragmentShader.replace("#include <map_fragment>", `
    vec2 uv = vMapUv;
    vec2 tc = vec2(uv.x*8.4,uv.y);
    float design = floor(6.0*h21(vec2(floor((uv.x+1.0)/5.0),8.5)));
    vec2 decal = vec2(gl_FrontFacing ? uv.x : -uv.x, (design+0.055+0.89*uv.y)/6.0);
    vec3 ad = texture2D(map,decal).rgb;
    float panel = h21(vec2(floor(uv.x/5.0),2.0));
    float dirt = vn(tc*vec2(13.0,1.8))*0.55+vn(tc*vec2(3.2,0.65))*0.45;
    float joint = abs(fract(uv.x*2.0+0.5)-0.5);
    float slab = 0.24+0.095*vn(tc*40.0)+0.07*panel;
    float steel = 0.27+0.085*sin(uv.y*44.0)+0.065*cos(uv.y*22.0);
    vec3 surface = panel < 0.15 ? vec3(slab) : panel < 0.32 ? vec3(steel) : ad;
    surface *= (0.7+0.37*dirt)*(0.47+0.53*smoothstep(0.01,0.47,uv.y+dirt*0.11));
    surface *= 0.44+0.56*smoothstep(0.0,0.007,joint);
    float bolt = length(vec2(joint*4.2-0.07,abs(uv.y-0.5)-0.35));
    surface = mix(surface,vec3(0.051),1.0-smoothstep(0.012,0.025,bolt));
    diffuseColor.rgb *= surface;`);
}

export function surroundings({ scene, track, offset, clearOf, addPt, rnd, mobile, bankMaterial }) {
  const { centerline: cl, wall, heading, s } = track;
  const steel = new THREE.MeshStandardMaterial({ roughness:0.62, metalness:0.26 });
  const emissive = new THREE.MeshBasicMaterial();
  const box = new THREE.BoxGeometry();
  const barrel = new THREE.CylinderGeometry(0.5,0.49,1,7);
  const sphere = new THREE.IcosahedronGeometry(0.5,0);
  const frame = new THREE.Matrix4(), tint = new THREE.Color();
  const batches = new Map();
  function part(geometry,material,color,x,y,z,w,h,d,angle=0) {
    const m = new THREE.Matrix4().makeRotationZ(angle).scale(new THREE.Vector3(w,h,d))
      .setPosition(x,y,z).premultiply(frame);
    // Local batches avoid drawing the entire circuit in the road mirror.
    const key = [geometry.id,material.id,Math.floor(m.elements[12]/235),Math.floor(m.elements[14]/235)].join("/");
    let batch = batches.get(key);
    if (!batch) batches.set(key,batch={geometry,material,instances:[]});
    batch.instances.push([m,color]);
  }
  const block = (...args) => part(box,steel,...args);
  const lamp = (...args) => part(box,emissive,...args);
  const white = new THREE.Color(4.8,5.2,6.1), warm = new THREE.Color(4.2,3.15,1.98);
  const red = new THREE.Color(6.2,0.055,0.015), amber = new THREE.Color(4.2,1.14,0.03);
  const metal = 0x73808a, dark = 0x233039;
  function marshal(x,z) {
    part(barrel,steel,0x28303c,x-0.1,0.43,z,0.14,0.86,0.17);
    part(barrel,steel,0x28303c,x+0.1,0.43,z,0.14,0.86,0.17);
    part(barrel,steel,0xe45219,x,1.09,z,0.5,0.76,0.34);
    block(0xeaeadd,x,1.08,z+0.016,0.51,0.088,0.35);
    part(sphere,steel,0xd59b75,x,1.58,z,0.31,0.36,0.31);
    part(sphere,steel,0xe6e1cf,x,1.72,z,0.38,0.23,0.38);
  }
  const hill = new THREE.PlaneGeometry(2,2,28,16).rotateX(-Math.PI/2);
  const p = hill.attributes.position;
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const ridge = (1-x*x)*(1-z*z);
    p.setY(i,ridge*ridge*(0.86+0.16*Math.sin(5*x+2*z)+0.07*Math.cos(12*x-3*z)+0.09*rnd()));
  }
  hill.computeVertexNormals();
  const coats = [0x29333c,0x1a263d,0xd3422b,0xcda54a,0x255477,0x745764,0x9f9c93,0x546458];
  function terrace() {
    const rows = mobile ? 5 : 6+Math.floor(6*rnd());
    const covered = rnd()<0.78;
    const roof = rows*0.66+4.1;
    const occupancy = 0.52+0.48*rnd();
    const group = coats[Math.floor(rnd()*coats.length)];
    for (let r=0; r<rows; r++) {
      const h = 1.3+r*0.66, z = 5.5-r*1.16;
      block(0x3b444b,0,h/2,z,35,h,1.18);
      for (let j=-23;j<=23;j++) {
        if (j%12 === 0 || rnd()>occupancy) continue;
        const x = j*0.73+0.07*rnd(), top = h+0.72+rnd()*0.42;
        const coat = rnd()<0.27 ? group : coats[Math.floor(rnd()*coats.length)];
        part(barrel,steel,coat,x,top-0.48,z,0.54,0.68,0.47);
        part(sphere,steel,rnd()<0.48 ? 0xc49878 : 0x28272a,x,top,z,0.34,0.39,0.34);
        if (rnd()<0.055) lamp(white,x+0.17,top-0.09,z+0.27,0.073,0.102,0.025);
      }
    }
    for (let x=-17; x<=17; x+=4.25) {
      if (covered) {
        block(metal,x,roof/2,-7.1,0.15,roof,0.17);
        block(metal,x,roof-0.28,0,0.18,0.28,14.4);
        lamp(rnd()>0.7 ? warm : white,x,roof-0.52,5.7,3.24,0.10,0.2);
        if (Math.abs(x)<17) block(metal,x+2.12,roof-0.54,7.04,4.31,0.055,0.05,x%8.5 ? 0.17 : -0.17);
      }
      block(metal,x,1.8,6.22,0.05,1.35,0.06);

    }
    if (covered) {
      block(0x8b939c,0,roof,0,39,0.18,14.9);
      block(dark,0,roof-0.93,7.04,38,0.08,0.07);
    }
    block(metal,0,2.43,6.22,35,0.058,0.056);
    block(0x17202c,0,0.87,6.14,35,1.03,0.095);
    lamp(red,0,0.99,6.22,35,0.08,0.06);
  }
  // Multi-level hospitality suites and the tall timing box by the
  // start straight. Set the glazing back behind railings and pillars.
  function gallery(tower) {
    const bays = tower ? 5 : 8+Math.floor(rnd()*5);
    const span = bays*3.2;
    const decks = tower ? 6 : rnd()<0.5 ? 2 : 3;
    const cladding = rnd()>0.5 ? 0x465569 : 0x8a8b84;
    block(dark,0,1.52,0,span,3.04,10);
    for (let r=0;r<decks;r++) {
      const y = 3.1+3.3*r;
      block(cladding,0,y,0,span+1,0.30,12);
      block(0x101a29,0,y+1.59,-1.12,span,3,7);
      block(metal,0,y+1.16,5.71,span,0.06,0.06);
      block(dark,0,y+0.52,5.71,span,0.72,0.04);
      for (let j=0;j<bays;j++) {
        const x = (j-(bays-1)/2)*3.2;
        const lit = rnd();
        const glass = lit<0.16 ? new THREE.Color(0.036,0.055,0.084) :
          (lit<0.53 ? new THREE.Color(0.69,0.46,0.27) : new THREE.Color(0.27,0.39,0.5)).multiplyScalar(0.44+0.98*rnd());
        lamp(glass,x,y+1.67,2.46,3.13,2.87,0.11);
        block(metal,x-1.59,y+1.68,4.64,0.12,3.2,0.14);
        block(dark,x,y+1.6,2.59,0.055,2.98,0.05);
        block(metal,x,y+0.64,5.7,0.052,1.1,0.05);
        if (lit>0.16) {
          lamp(lit<0.53 ? warm : white,x,y+2.9,2.64,2.57,0.105,0.08);
          const n = Math.floor(4*rnd());
          for (let k=0;k<n;k++) {
            const u = x-1.01+k*0.88+0.25*rnd(), h = y+1.72+0.18*rnd();
            part(barrel,steel,dark,u,h-0.65,3.35,0.43,1.03,0.36);
            part(sphere,steel,0x4c413c,u,h,3.36,0.29,0.34,0.3);
          }
        }
      }
    }
    const roof = 3.1+3.3*decks;
    block(0x939596,0,roof,0.5,span+2,0.41,13);
    lamp(tower ? red : white,0,roof-0.16,7.04,span+1.92,0.084,0.08);
    for (let k=-1;k<=1;k++) {
      const x = k*span*0.29;
      block(metal,x,roof+0.93,-2.15,2.8,1.55,2.21);
      if (tower || !k) {
        const height = 3+4*rnd();
        block(metal,x,roof+height/2,-1,0.074,height,0.074);
        lamp(red,x,roof+height,-1,0.13,0.19,0.13);
      }
    }
  }

  // Maintenance bay with a cab and equipment trailer. Keep vehicles
  // parallel to the service lane and outside the marshal sightline.
  const tyre = new THREE.CylinderGeometry(0.5,0.5,1,12).rotateX(Math.PI/2);
  function transporter() {
    const livery = rnd()<0.5 ? 0xd8dad5 : 0x32415a;
    block(dark,0,0.84,0,13.4,0.46,2.39);
    block(livery,-1.54,2.41,0,10.55,2.78,2.58);
    block(0x29303b,-1.54,2.14,1.31,10.55,0.35,0.058);
    for (let x=-6.7;x<3.8;x+=1.16) block(0x727d85,x,2.41,1.301,0.027,2.76,0.02);
    block(metal,-1.54,3.78,1.31,10.65,0.07,0.072);
    block(dark,-1.54,1.06,1.31,10.65,0.12,0.072);
    for (let k=0;k<3;k++) block(0xc44328,0.3+k*0.51,2.76,1.33,0.32,1.31,0.054,-0.4);
    block(0xdde0d9,5.52,1.65,0,2.7,1.64,2.46);
    block(0x19303d,5.52,2.77,0,2.68,0.8,2.42);
    block(0xc1c2bd,5.47,3.28,0,2.68,0.28,2.48);
    for (const x of [-5.8,-4.7,3,5.86]) {
      part(tyre,steel,0x15171c,x,0.52,0,1.03,1.03,2.61);
      part(tyre,steel,metal,x,0.52,1.31,0.48,0.48,0.08);
    }
    for (let x=-6.5;x<4;x+=2.5) lamp(amber,x,1.22,1.34,0.1,0.065,0.06);
  }

  let towerPlaced = false;
  let next = 0;
  for (let i=0; i<cl.length; i++) {
    if (s[i]<next) continue;
    next = s[i]+42+rnd()*30;
    for (const side of [-1,1]) {
      const setup = (distance,margin) => {
        const [x,y] = offset(cl,i,side*(wall+distance));
        if (!clearOf(x,y,wall+margin)) return false;
        frame.makeRotationY(heading[i]+(side<0 ? Math.PI : 0)).setPosition(x,0,-y);
        addPt(x,y);
        return true;
      };
      const straight = Math.abs(track.curvature[i]) < 0.0028;
      const paddock = s[i]<480 || s[i]>track.length-250;
      if (straight && (paddock || rnd()<0.22) && setup(30,22)) {
        gallery(paddock && !towerPlaced);
        towerPlaced ||= paddock;
        for (const u of [-17,17]) {
          const a = new THREE.Vector3(u,0,0).applyMatrix4(frame);
          addPt(a.x,-a.z);
        }
      } else if (rnd()<0.52 && setup(26,21)) {
        terrace();
        for (const u of [-16,16]) {
          const a = new THREE.Vector3(u,0,0).applyMatrix4(frame);
          addPt(a.x,-a.z);
        }
      } else if (setup(39,33)) {
        part(hill,bankMaterial,0x435633,0,-0.06,0,28,4+rnd()*8,16);
      }
      if (rnd()<0.2 && setup(11.4,8)) {
        transporter();
        continue;
      }
      if (rnd()>0.54 || !setup(9.6,3.2)) continue;
      // Steel-framed marshal posts, light panel, safety equipment and aerial.
      block(0x343c44,0,1.37,-1.3,4.4,2.74,0.14);
      block(0x85919a,0,2.85,0,5,0.18,3.4);
      for (const x of [-2,2]) for (const z of [-1.3,1.3]) block(metal,x,1.42,z,0.09,2.84,0.09);
      lamp(warm,0,2.7,0.65,3.6,0.08,0.11);
      block(metal,-2,4.26,-1,0.045,3.2,0.045);
      lamp(amber,-2,5.9,-1,0.105,0.14,0.105);
      block(dark,1.4,2.12,1.36,1.08,0.77,0.16);
      block(0xaf2718,2.7,0.55,1,0.72,1.1,0.65);
      marshal(-1.3,0.56);
      if (rnd()>0.4) marshal(0.43,0.27);
    }
  }
  for (const {geometry,material,instances} of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry,material,instances.length);
    instances.forEach(([m,c],i) => {
      mesh.setMatrixAt(i,m);
      mesh.setColorAt(i,tint.set(c));
    });
    scene.add(mesh);
  }
}

// Six original panel designs. Change the sponsor by runs of boards,
// keeping all the barriers in the same draw and texture atlas.
export function signs() {
  const sheet = document.createElement("canvas");
  sheet.width = 1024; sheet.height = 768;
  const ctx = sheet.getContext("2d");
  const designs = [
    ["#151922","#ed3733","PITWALL","RACING"],
    ["#005c50","#e8d3a0","APEX","MOTORSPORT"],
    ["#c92328","#ffffff","NOVA","///"],
    ["#182b4f","#8dc9ed","VECTOR","ENGINEERING"],
    ["#ebcf44","#b32226","PITWALL","GP"],
    ["#e6e3d8","#161f30","P W","GRAND PRIX"],
  ];
  designs.forEach(([base,accent,name,tag],i)=>{
    ctx.save();
    ctx.translate(0,i*128);
    ctx.fillStyle = base; ctx.fillRect(0,0,1024,128);
    ctx.fillStyle = accent;
    ctx.transform(1,0,-0.34,1,22,0);
    for (let j=0;j<3;j++) ctx.fillRect(86+j*29,29,21,70);
    ctx.fillStyle = i<4 ? "#f2f3f0" : accent;
    ctx.textBaseline = "middle";
    ctx.font = "900 85px Arial, sans-serif";
    ctx.fillText(name,205,68,468);
    ctx.fillStyle = accent;
    ctx.font = "bold 38px Arial, sans-serif";
    ctx.fillText(tag,706,68,247);
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(sheet);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

// Raised course furniture beyond the run-off. Leave the gap at pit
// entry, and use both wall polylines so the road follows tight bends.
export function serviceLanes(scene,track,strip,merge,nearPit,clearOf) {
  const {centerline: cl,wall,s,length} = track;
  const pieces = [];
  for (const side of [1,-1]) {
    const edge = side>0 ? track.wall_left : track.wall_right;
    const mask = new Uint8Array(cl.length);
    for (let i=0;i<cl.length;i++) {
      const [x,y] = edge[i];
      const u = x+(x-cl[i][0])*0.29, v = y+(y-cl[i][1])*0.29;
      if (clearOf(u,v,wall+2) && !nearPit([u,v])) mask[i] = 1;
    }
    pieces.push(strip(cl,s,length,side*(wall+2.2),side*(wall+7.5),0.006,0.006,{mask}));
  }
  const material = new THREE.MeshStandardMaterial({color:0x42474b,roughness:0.58});
  material.onBeforeCompile = sh=>{
    sh.vertexShader = "varying vec2 lane;\n"+sh.vertexShader
      .replace("#include <begin_vertex>",`#include <begin_vertex>
        lane = vec2(uv.x,abs(uv.y)-${(wall+2.2).toFixed(4)});`);
    sh.fragmentShader = "varying vec2 lane;\n"+sh.fragmentShader
      .replace("#include <color_fragment>",`#include <color_fragment>
        float margin = abs(lane.y-2.65);
        float dashed = step(0.62,fract(lane.x*0.167));
        float line = max(step(2.39,margin)*step(margin,2.49),step(margin,0.065)*dashed);
        float runoff = 1.0-0.24*abs(sin(lane.y*3.6+sin(lane.x*0.13)*0.25));
        diffuseColor.rgb = mix(diffuseColor.rgb*runoff,vec3(0.47,0.44,0.32),line);
      `);
  };
  const mesh = new THREE.Mesh(merge(pieces),material);
  mesh.userData.cover = true;
  scene.add(mesh);
}
