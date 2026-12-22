// Circuit spectators. One instanced draw per seating block, with a coarse
// mesh for wide angles. Local +Z looks towards the track. Distances in m.
import * as THREE from "three";
import { grandstandDetails } from "./grandstand.js";

const TROUSERS=0, SHIRT=1, SKIN=2, SHOE=3, CAP=4, HAIR=5, PEAK=6, PHONE=7,
  TRIM=8, CHAIR=9, SLEEVE=10, SHADES=11, EAR=12, CUFF=13;
const LEGS=0, CHEST=1, HEAD=2, UPPER=3, LOWER=4;

// Sweep elliptical cross sections around each limb. The per-vertex tags
// identify material, joint and baked shelter from adjacent body parts.
export function spectatorMesh(standing, detailed) {
  const position=[], tags=[], index=[];
  const sides = detailed ? 8 : 5;
  function ring(role,joint,sections,n=sides) {
    const first = position.length/3;
    for (let j=0;j<sections.length;j++) {
      const [x,y,z,w,d,shade=1] = sections[j];
      for (let i=0;i<n;i++) {
        const t = Math.PI*2*(i+0.5)/n;
        position.push(x+w*Math.sin(t),y,z+d*Math.cos(t));
        tags.push(role,joint,shade);
        if (j) {
          const a = first+(j-1)*n+i, b = first+(j-1)*n+(i+1)%n;
          index.push(a,b,a+n, b,b+n,a+n);
        }
      }
    }
    const last = first+(sections.length-1)*n;
    for(let i=1; i<n-1; i++) index.push(first,first+i+1,first+i,last,last+i,last+i+1);
  }
  function block(role, joint, x,y,z,w,h,d,ao=1) {
    // A four-sided ring has its corners at 45 degrees.
    const a=w*Math.SQRT1_2, b=d*Math.SQRT1_2;
    ring(role,joint,[[x,y-h/2,z,a,b,ao*0.78],[x,y+h/2,z,a,b,ao]],4);
  }

  if (!standing) {
    block(CHAIR,LEGS,0,0.69,-0.145,0.48,0.53,0.065);
    block(CHAIR,LEGS,0,0.42,0.05,0.46,0.084,0.39,0.55);
    if (detailed) block(CHAIR,LEGS,0,0.20,-0.08,0.095,0.4,0.08,0.26);
  }
  for (const side of [-1,1]) {
    const x=side*0.105, z=standing ? 0 : 0.36;
    if (detailed) {
      block(SHOE,LEGS,x,0.062,z+0.052,0.116,0.112,0.248,0.61);
      ring(TROUSERS,LEGS,[
        [x,0.085,z,0.058,0.061,0.46], [x,0.275,z-0.013,0.074,0.084,0.71],
        [x,0.462,z,0.079,0.091,0.88],[x,standing?0.92:0.568,0,0.11,0.126,0.44]
      ],6);
      if (!standing) block(TROUSERS,LEGS,x,0.52,0.21,0.184,0.145,0.411,0.8);
    } else {
      block(TROUSERS,LEGS,x,standing?0.45:0.27,z,0.16,standing?0.9:0.54,0.17,0.7);
      if (!standing) block(TROUSERS,LEGS,x,0.51,0.17,0.19,0.15,0.44,0.6);
    }
  }
  const lift = standing ? 0.39 : 0;
  function torso(role,joint,sections,n=sides) {
    ring(role,joint,sections.map(([x,y,...rest])=>[x,y+lift,...rest]),n);
  }
  torso(SHIRT,CHEST,[
    [0,0.50,0.018,0.185,0.128,0.44], [0,0.59,0.032,0.2,0.15,0.64],
    ...(detailed ? [[0,0.633,0.034,0.194,0.138,0.60],[0,0.689,0.042,0.205,0.151,0.86],
      [0,0.77,0.052,0.192,0.142,0.8]] : []),
    [0,0.89,0.061,0.206,0.153,0.94], [0,0.985,0.064,0.232,0.137,1.0],
    [0,1.053,0.068,0.099,0.085,0.56]
  ]);
  if (detailed) {
    torso(TRIM,CHEST,[[0,1.024,0.066,0.127,0.095,0.74],[0,1.062,0.074,0.106,0.082,0.8]]);
    torso(SKIN,HEAD,[[0,1.04,0.072,0.069,0.066,0.43],[0,1.127,0.079,0.069,0.068,0.52]]);
  }
  // The face projects forward from the neck. Angle the jaw into the
  // chin and shape the crown independently of hats and ear protection.
  torso(SKIN,HEAD,[
    [0,1.076,0.131,0.044,0.066,0.53], [0,1.12,0.114,0.077,0.101,0.78],
    ...(detailed ? [[0,1.16,0.099,0.091,0.115,0.95],[0,1.19,0.095,0.093,0.109,0.76]] : []),
    [0,1.223,0.09,0.095,0.124,0.87], [0,1.30,0.08,0.071,0.094,0.96]
  ],detailed?10:5);
  if (detailed) {
    torso(SKIN,HEAD,[[0,1.151,0.197,0.019,0.031,0.63],[0,1.204,0.192,0.012,0.016,0.97]],5);
    torso(HAIR,HEAD,[[0,1.104,0.036,0.094,0.078,0.58],[0,1.246,0.06,0.104,0.105,0.85]]);
    block(SHADES,HEAD,0,1.193+lift,0.211,0.035,0.009,0.012);
    for (const side of [-1,1]) {
      block(SHADES,HEAD,side*0.042,1.187+lift,0.205,0.071,0.038,0.02);
      block(SHADES,HEAD,side*0.086,1.197+lift,0.144,0.011,0.01,0.123);
      torso(SKIN,HEAD,[[side*0.088,1.143,0.085,0.014,0.02,0.7],[side*0.09,1.194,0.081,0.018,0.022]],5);
      block(EAR,HEAD,side*0.101,1.175+lift,0.078,0.045,0.091,0.071);
    }
  }
  torso(CAP,HEAD,[[0,1.229,0.089,0.108,0.132,0.74],[0,1.301,0.081,0.094,0.113],[0,1.327,0.08,0.042,0.062]]);
  block(PEAK,HEAD,0,1.233+lift,0.215,0.18,0.017,0.121);
  // Straight arms in the bind pose. Elbows, wrists and phones are
  // articulated together in the vertex shader.
  for (const s of [-1,1]) {
    const x=s*0.219;
    torso(SHIRT,UPPER,[[x,0.746,0.062,0.057,0.075,0.77],
      [x,0.95,0.065,0.079,0.084,1],[x,1.007,0.066,0.044,0.05,0.94]],detailed?6:4);
    torso(SLEEVE,UPPER,[[x,0.676,0.063,0.055,0.059,0.75],[x,0.764,0.062,0.063,0.071,0.83]],5);
    torso(SLEEVE,LOWER,[[x,0.432,0.064,0.037,0.042,0.9],[x,0.702,0.064,0.058,0.067,0.8]],detailed?6:4);
    if (detailed) {
      torso(CUFF,LOWER,[[x,0.419,0.064,0.044,0.043],[x,0.451,0.064,0.047,0.046]],5);
      torso(SKIN,LOWER,[[x,0.318,0.066,0.031,0.032],[x,0.395,0.064,0.047,0.053],[x,0.435,0.064,0.037,0.04,0.75]],5);
    } else block(SKIN,LOWER,x,0.38+lift,0.064,0.087,0.118,0.089);
    if (s>0) block(PHONE,LOWER,x,0.314+lift,0.105,0.101,0.154,0.018);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(position,3));
  g.setAttribute("fanPart",new THREE.Float32BufferAttribute(tags,3));
  g.setIndex(index);
  g.computeVertexNormals();
  // Account for a raised hand above the neutral pose during culling.
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,0.88+lift,0.15),1.42);
  return g;
}

// Keep gesture timing and posture independent even for neighbours wearing
// matching colours. One shared world-space focus makes spectators track
// a passing car, then ease back to watching the next section of road.
const fanVertex = `
  attribute vec3 fanPart;
  attribute vec4 fan;
  uniform float crowdTime, crowdRain;
  uniform vec4 crowdFocus;
  varying vec4 garment;
  varying vec2 character;

  mat2 turn(float a) {
    float c=cos(a), s=sin(a);
    return mat2(c,-s,s,c);
  }

  void poseFan(inout vec3 p,inout vec3 n,inout vec3 col) {
    float part=fanPart.x, joint=fanPart.y;
    float seed=fan.x, mood=fan.y, shelter=fan.z, lift=fan.w;
    vec4 v = fract(seed*vec4(41.35,13.05,174.22,311.09));
    vec4 w = fract(seed*vec4(103.4,229.5,6.87,57.24));
    vec3 hair = mix(vec3(0.017,0.012,0.009),vec3(0.32,0.205,0.094),pow(v.x,4.0));
    vec3 skin = mix(vec3(0.094,0.032,0.016),vec3(0.79,0.47,0.285),0.08+0.91*v.z);
    vec3 trim = v.w<0.31 ? vec3(0.025,0.035,0.05) : vec3(0.7,0.65,0.6);
    bool hood = w.x>0.71 && crowdRain>0.08+0.7*v.x;
    bool cap = w.x<0.61;
    bool phone = mood>0.66 && mood<0.84;
    bool sleeves = w.z<0.38+0.62*crowdRain;
    vec3 colour = col;
    if (part==${TROUSERS}.0) colour=mix(vec3(0.018,0.02,0.022),vec3(0.094,0.133,0.202),w.w);
    if (part==${SKIN}.0) colour=skin;
    if (part==${SHOE}.0) colour=w.y>0.7 ? vec3(0.39) : vec3(0.024);
    if (part==${CAP}.0 || part==${PEAK}.0) colour=hood ? col : cap ? (w.y>0.72 ? trim : col) : hair;
    if (part==${HAIR}.0) colour=hood ? col : hair;
    if (part==${TRIM}.0 || part==${CUFF}.0) colour=sleeves ? trim : skin;
    if (part==${SLEEVE}.0) colour=sleeves ? col*0.8 : skin;
    if (part==${SHADES}.0 || part==${PHONE}.0) colour=vec3(0.012,0.017,0.024);
    if (part==${EAR}.0) colour=v.y<0.13 ? vec3(0.92,0.47,0.018) : vec3(0.015);
    if (part==${CHAIR}.0) colour=vec3(0.036,0.07,0.115);
    garment=vec4(p.x,p.y-lift,p.z,part);
    character=vec2(seed,joint);
    col=colour*fanPart.z*shelter;
    if ((mood<0.0 && part!=${CHAIR}.0) || (!cap && part==${PEAK}.0) ||
        (!phone && part==${PHONE}.0) || (v.y>0.23 && part==${EAR}.0) ||
        ((w.w>0.33 || crowdRain>0.38) && part==${SHADES}.0)) {
      p=vec3(0.0);
      return;
    }
    if (joint==${LEGS}.0) return;
    float t = crowdTime*(0.87+0.56*w.y)+seed*52.0;
    vec3 target = crowdFocus.xyz-instanceMatrix[3].xyz;
    float d2 = dot(target,target);
    float close = crowdFocus.w*(1.0-smoothstep(1200.0,8500.0,d2));
    float side = sign(p.x);
    float lean = 0.42*(v.w-0.38)+0.027*sin(t)+0.11*close;
    // Change the cut of the shoulders independently of the waist. Keep
    // shoulder and sleeve pivots together even for a slouching spectator.
    if (joint!=${HEAD}.0) {
      p.x*=0.94+0.24*(w.y-0.33)+0.1*(v.x-0.5)*smoothstep(0.58,1.02,p.y-lift);
      if (joint==${CHEST}.0) p.z+=0.063*(w.x-0.23)*sin(7.5*(p.y-0.54-lift));
    }
    if (joint==${HEAD}.0) {
      if (part==${HAIR}.0) {
        float longHair = smoothstep(0.52,0.98,w.z);
        p.y-=max(longHair,hood?0.49:0.0)*0.29*(1.0-step(1.21,p.y-lift));
        p.x*=hood ? 1.24 : 0.91+0.28*longHair;
        p.z+=hood ? 0.018 : -0.03*longHair;
      }
      if (part==${CAP}.0 && hood) p.xz=vec2(0.0,0.08)+(p.xz-vec2(0.0,0.08))*1.18;
      p.x*=0.89+0.18*v.y;
      float tracking = dot(target,normalize(instanceMatrix[0].xyz))*inversesqrt(d2+4.0);
      mat2 pitch = turn(lean+0.033+0.28*(w.w-0.55)+0.07*sin(t+v.y));
      p.yz=vec2(1.09+lift,0.08)+pitch*(p.yz-vec2(1.09+lift,0.08));
      n.yz=pitch*n.yz;
      mat2 look = turn((v.y-0.5)*(1.21-0.93*close)+0.067*sin(t+1.7)+1.04*close*tracking);
      p.xz=vec2(0.0,0.08)+look*(p.xz-vec2(0.0,0.08));
      n.xz=look*n.xz;
    }
    if (joint>=${UPPER}.0) {
      bool cheer = mood>=0.84 && (side<0.0 || v.z>0.52);
      bool film = phone && side>0.0;
      float wave = sin(4.4*t+side);
      float raise = 0.25+0.48*v.y-0.34*step(0.1,lift)+0.033*wave;
      float bend = 0.63+0.49*w.y;
      if (cheer) {
        raise = 1.88+0.55*close+0.27*wave+0.28*w.x;
        bend = 0.54+0.31*wave;
      } else if (film) {
        raise = 1.12+0.32*close+0.07*sin(t);
        bend = 1.49-0.14*close;
      } else if (mood>0.54 && mood<0.66) {
        // Hands together in front of the chest.
        raise = 0.8;
        bend = 1.54;
        p.x -= side*(0.105+0.043*sin(12.0*t))*smoothstep(0.0,0.30,0.69+lift-p.y);
      } else if (mood<0.18 && side<0.0) {
        raise=0.64+0.16*w.y;
        bend=2.27+0.12*sin(t);
        p.x+=0.08*smoothstep(0.0,0.26,0.67+lift-p.y);
      }
      vec2 shoulder=vec2(0.949+lift,0.062);
      vec2 elbow=vec2(0.687+lift,0.064);
      if (joint==${LOWER}.0) {
        mat2 forearm=turn(bend);
        p.x-=side*min(0.07,max(0.0,elbow.x-p.y)*0.22);
        p.yz=elbow+forearm*(p.yz-elbow);
        n.yz=forearm*n.yz;
      }
      mat2 arm=turn(raise);
      p.yz=shoulder+arm*(p.yz-shoulder);
      n.yz=arm*n.yz;
    }
    vec2 seat=vec2(0.52+lift,0.032);
    mat2 spine=turn(-lean);
    p.yz=seat+spine*(p.yz-seat);
    n.yz=spine*n.yz;
    p.x+=(w.w-0.5)*0.157*max(0.0,p.y-seat.x);
  }
`;

// Paint features in the undeformed pose so clothing follows the arms and
// the face follows the head. Fade subpixel marks out on a long/wide shot.
const fanFragment=`
  varying vec4 garment;
  varying vec2 character;
  float patchAt(vec2 p, vec2 center, vec2 extent, float aa) {
    vec2 d=abs(p-center)-extent;
    return 1.0-smoothstep(-aa,aa,max(d.x,d.y));
  }
  void dress(inout vec3 colour) {
    vec3 p=garment.xyz;
    float x=abs(p.x), y=p.y, part=garment.w;
    float aa=max(0.001,length(fwidth(p))*0.35);
    float show=1.0-smoothstep(0.009,0.05,aa);
    if (show<=0.0) return;
    float seed=character.x;
    vec4 style=fract(seed*vec4(284.12,521.23,100.9,73.208));
    vec3 base=colour;
    if(part==${SHIRT}.0) {
      // Jersey panels, team stripes, zipped rain jackets and passes.
      vec3 ink=style.z<0.4 ? vec3(0.012,0.018,0.037) : vec3(0.74,0.747,0.692);
      float shoulder=smoothstep(0.967-aa,0.978+aa,y-0.22*(x-0.14));
      if(style.x>0.68) colour=mix(colour,ink,0.88*shoulder);
      if (character.y==${CHEST}.0) {
        float fold=0.06*sin(64.0*p.x+4.2*sin(27.0*y+15.0*seed))+0.097*sin(87.0*y+28.0*p.x+seed*125.0);
        colour*=1.0+fold*(0.95-0.71*smoothstep(0.57,0.96,y));
        if(style.x<0.27) {
          float stripe=abs(y-0.846+0.31*p.x);
          colour=mix(colour,ink,0.85*(1.0-smoothstep(0.032-aa,0.032+aa,stripe)));
        }
        if(p.z>0.093) {
          if(style.z<0.65) {
            float zip=1.0-smoothstep(0.005,0.01+aa,x);
            colour=mix(colour,vec3(0.012),zip);
            colour=mix(colour,ink,patchAt(p.xy,vec2(0.09,0.91),vec2(0.031,0.019),aa));
            colour=mix(colour,ink,patchAt(p.xy,vec2(-0.091,0.918),vec2(0.039,0.009),aa));
            colour=mix(colour,ink,patchAt(p.xy,vec2(-0.094,0.894),vec2(0.027,0.005),aa));
          } else if(style.w<0.53) {
            float logo=abs(abs(x+0.37*(y-0.844)-0.046)-0.022);
            colour=mix(colour,ink,patchAt(vec2(logo,y),vec2(0.0,0.844),vec2(0.012,0.05),aa));
          }
          if(style.y>0.57) {
            float cord=abs(x-0.313*(y-0.737));
            colour=mix(colour,vec3(0.014,0.017,0.022),1.0-smoothstep(0.006,0.012+aa,cord));
            colour=mix(colour,vec3(0.62,0.645,0.63),patchAt(p.xy,vec2(0.0,0.714),vec2(0.041,0.051),aa));
            colour=mix(colour,vec3(0.42,0.031,0.016),patchAt(p.xy,vec2(0.0,0.74),vec2(0.041,0.013),aa));
          }
        }
      } else {
        if(style.z<0.7) colour=mix(colour,ink,patchAt(vec2(0.0,y),vec2(0.0,0.79),vec2(1.0,0.014),aa));
        colour*=0.93+0.07*sin(y*86.0+p.z*42.0);
      }
    } else if (part==${SKIN}.0 && character.y==${HEAD}.0 && p.z>0.13) {
      vec2 eye=vec2(x-0.036,y-1.189);
      float socket=1.0-smoothstep(0.009,0.038+aa,length(eye*vec2(0.83,1.5)));
      float iris=1.0-smoothstep(0.006,0.012+aa,length(eye*vec2(0.73,1.5)));
      float brow=patchAt(vec2(x,y-0.12*x),vec2(0.035,1.201),vec2(0.024,0.004),aa);
      float lip=patchAt(vec2(p.x,y+0.16*x),vec2(0.0,1.119),vec2(0.027,style.w>0.79?0.011:0.004),aa);
      colour*=(1.0-0.42*socket)*(1.0-0.91*max(brow,iris))*(1.0-vec3(0.63,0.85,0.86)*lip);
      float stubble=1.0-smoothstep(1.12,1.149,y-0.28*x);
      if(style.x<0.32) colour*=1.0-0.78*stubble;
      if(fract(103.4*seed)<0.61) colour*=1.0-0.45*smoothstep(1.154,1.201,y);
    } else if (part==${SHADES}.0) {
      colour+=vec3(0.05,0.115,0.21)*smoothstep(1.18,1.208,y);
    } else if (part==${CAP}.0 && p.z>0.165 && fract(103.4*seed)<0.61) {
      colour=mix(colour,vec3(0.758,0.71,0.58),patchAt(p.xy,vec2(0.0,1.268),vec2(0.028,0.014),aa));
    }
    colour=mix(base,colour,show);
  }
`;

function material(time, rain, focus) {
  const mat = new THREE.MeshStandardMaterial({roughness:0.9, envMapIntensity:0.62});
  mat.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,{crowdTime:time,crowdRain:rain,crowdFocus:focus});
    shader.vertexShader = fanVertex+shader.vertexShader
      .replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
        vec3 fanPosition = position;
        poseFan(fanPosition,objectNormal,vColor.rgb);`)
      .replace("#include <begin_vertex>","vec3 transformed=fanPosition;");
    shader.fragmentShader=fanFragment+shader.fragmentShader
      .replace("#include <color_fragment>","#include <color_fragment>\ndress(diffuseColor.rgb);");
  };
  return mat;
}

const clothing = [0x24334b,0x141d28,0x214991,0x454847,0xe2e1d4,0xac2720,0xf47d18,
  0x285e66,0x261f1b,0xe4ba37,0x7296af,0x801e29,0xe6e7e8,0x3f4559,0x277b62,0x292931];
const teams = [0xcc261c,0xe57e12,0x15233a,0x24549c,0x1b7473,0xa11924];

export function audience(scene, random, time, rain, mobile) {
  const focus = {value:new THREE.Vector4()};
  const fabric = material(time,rain,focus);
  const dress = grandstandDetails(scene,time);
  const blocks = [], templates = new Map();
  const pick = list => list[Math.floor(random()*list.length)];
  const up = new THREE.Vector3(0,1,0);
  const facing = new THREE.Quaternion(), size = new THREE.Vector3();
  const p = new THREE.Vector3(), tint = new THREE.Color();

  function batch(matrix, standing=false) {
    const instances = [], data=[], colours=[];
    const local = pick(teams);
    let family = local;
    return {
      team:local,
      add(x,y,z,depth=1,occupied=true,yaw=0,basis=matrix,uniform=null) {
        if (random()<0.32) family = random()<0.5 ? local : pick(teams);
        const shirt = uniform ?? (random()<0.35 ? family : pick(clothing));
        tint.setHex(shirt).multiplyScalar(0.71+0.37*random());
        colours.push(tint.r,tint.g,tint.b);
        const width=0.81+0.28*random(), height=0.86+0.24*random();
        facing.setFromAxisAngle(up,yaw+(random()-0.5)*(standing ? 0.68 : 0.29));
        size.set(width,height,0.85+random()*0.18);
        instances.push(new THREE.Matrix4().compose(p.set(x,y,z),facing,size).premultiply(basis));
        const mood=uniform!=null ? 0.16+0.32*random() : random();
        data.push(random(),occupied ? mood : -1,depth,standing ? 0.39 : 0);
      },
      build() {
        if (!instances.length) return;
        const info=new THREE.InstancedBufferAttribute(new Float32Array(data),4);
        const colors=new THREE.InstancedBufferAttribute(new Float32Array(colours),3);
        function make(detailed) {
          const key = (standing ? 2 : 0)+(detailed ? 1 : 0);
          if (!templates.has(key)) templates.set(key,spectatorMesh(standing,detailed));
          const template=templates.get(key);
          // The vertex/index storage is shared across stands. Only the
          // per-seat data and placement matrices change between sections.
          const geo = new THREE.BufferGeometry();
          for (const name in template.attributes) geo.setAttribute(name,template.attributes[name]);
          geo.setIndex(template.index);
          geo.setAttribute("fan",info);
          geo.boundingSphere = template.boundingSphere;
          const mesh = new THREE.InstancedMesh(geo,fabric,instances.length);
          mesh.name = detailed ? "Spectators" : "Spectators (wide)";
          mesh.instanceColor=colors;
          instances.forEach((m,i)=>mesh.setMatrixAt(i,m));
          mesh.computeBoundingSphere();
          mesh.receiveShadow=true;
          scene.add(mesh);
          return mesh;
        }
        const far=make(false), near=mobile ? null : make(true);
        if (near) near.visible=false;
        blocks.push({near,far});
      },
    };
  }

  return {
    batch,
    stand(matrix,layout) {
      const {rows,columns,run,rise,base,front,covered,occupancy}=layout;
      const seats=batch(matrix);
      const fill=occupancy ?? (0.73+0.26*random());
      const aisle=columns>80 ? 26 : 18;
      for (let r=0;r<rows;r++) {
        const shade=covered ? 0.74-0.42*r/rows : 0.92;
        for (let j=0;j<columns;j++) {
          const col = j-(columns-1)/2;
          if (Math.abs(col-aisle*Math.round(col/aisle))<0.99) continue;
          const occupied=random()<fill;
          seats.add(col*0.65+0.032*Math.sin(j*13.4+r),base+r*rise,front-r*run,shade,occupied);
        }
      }
      seats.build();
      if(run<1.5) dress(matrix,layout,aisle,seats.team);
    },
    update(camera,height,car) {
      if (car) focus.value.set(car.x,0,-car.y,Math.min(1,(car.v||0)/32));
      else focus.value.w=0;
      const focal=height*camera.projectionMatrix.elements[5]/2;
      for (const {near,far} of blocks) {
        const sphere=far.boundingSphere;
        const distance=Math.max(1,sphere.center.distanceTo(camera.position)-sphere.radius*0.58);
        const px=focal/distance;
        // Hysteresis avoids changing the crowd every other frame on a zoom.
        if (near) near.visible=px>(near.visible ? 19 : 24);
        far.visible=!near?.visible && px>0.75;
      }
    },
  };
}
