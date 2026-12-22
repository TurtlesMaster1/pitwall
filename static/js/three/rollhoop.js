// NOVA's T-shaped recorder sits on the structural hoop behind the helmet.
// Model the two optical centres and derive the live feeds from those same
// positions, including heave, pitch and roll of the sprung chassis.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const pod = new THREE.Vector3(-0.49,1.142,0);
const lensOffset = 0.111;
const yAxis = new THREE.Vector3(0,1,0);

export function onCar(body,heading,reverse,origin,up) {
  const direction=reverse ? -1 : 1;
  const eye=pod.clone();
  eye.x+=direction*lensOffset;
  return mountedView(body, heading, origin, up, eye,
    new THREE.Vector3(20*direction,reverse ? -1.32 : -2.55,0), reverse ? 56 : 71);
}

// The eye, sightline and up vector must share the same local frame. Filtering
// only the eye in world space makes the halo bounce against the dashboard.
export function mountedView(body, heading, origin, up, eye, sight, fov) {
  const rotate = vector => vector.applyQuaternion(body.quaternion).applyAxisAngle(yAxis, heading);
  const want = rotate(eye).add(body.position.clone().applyAxisAngle(yAxis, heading)).add(origin);
  const target = rotate(sight).add(want);
  rotate(up.set(0, 1, 0));
  return {want, target, fov};
}

// Round only the exposed edges of the cast housings. Both sides, optics
// and the instrument aerials share one draw call and one geometry per cap.
function roundedBox(width,height,depth,radius) {
  const g=new THREE.BoxGeometry(width,height,depth,4,4,4);
  const inner=new THREE.Vector3(width,height,depth).multiplyScalar(0.5).addScalar(-radius);
  const min=inner.clone().negate();
  const p=new THREE.Vector3(), c=new THREE.Vector3();
  const {position,normal}=g.attributes;
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i);
    c.copy(p).clamp(min,inner);
    p.sub(c).normalize();
    normal.setXYZ(i,p.x,p.y,p.z);
    p.multiplyScalar(radius).add(c);
    position.setXYZ(i,p.x,p.y,p.z);
  }
  return g;
}

const variants=new Map();
function components(yellow) {
  const pieces=[];
  const black=0x17191e, grey=0x4e4e50, alloy=0x8f8a84, glass=0x101626;
  const cap=yellow ? 0xe2ef1e : 0x212228;
  function part(g,colour,x,y,z) {
    const count=g.attributes.position.count, tint=new THREE.Color(colour);
    const colors=new THREE.BufferAttribute(new Float32Array(count*3),3);
    for(let i=0;i<count;i++) colors.setXYZ(i,tint.r,tint.g,tint.b);
    g.setAttribute("color",colors);
    g.translate(x,y,z);
    pieces.push(g);
  }
  part(roundedBox(0.19,0.037,0.112,0.013),black,pod.x,0.947,0);
  part(roundedBox(0.106,0.159,0.064,0.017),black,pod.x,1.026,0);
  part(roundedBox(0.096,0.083,0.069,0.016),cap,pod.x,1.054,0);
  part(roundedBox(0.194,0.058,0.314,0.014),black,pod.x,pod.y-0.016,0);
  part(roundedBox(0.196,0.046,0.318,0.016),cap,pod.x,pod.y+0.027,0);
  for(const s of [-1,1]) {
    const end=pod.x+s*lensOffset;
    part(new THREE.CylinderGeometry(0.034,0.036,0.026,16).rotateZ(Math.PI/2),
      black,end-s*0.011,pod.y,0);
    part(new THREE.CylinderGeometry(0.023,0.023,0.006,16).rotateZ(Math.PI/2),
      glass,end+s*0.004,pod.y,0);
    part(roundedBox(0.046,0.017,0.006,0.0025),alloy,pod.x,1.124,0.158*s);
    for(const dx of [-0.062,0.062]) {
      part(new THREE.CylinderGeometry(0.006,0.006,0.006,6),grey,pod.x+dx,0.967,0.033*s);
    }
  }
  // Thin whips sit on the sloping nose. Place the short probe off-axis
  // so the air path through it clears the radio antenna's base.
  for(const [x,y,z,h] of [[0.89,0.664,0.048,0.19],[1.037,0.626,-0.055,0.119]]) {
    part(new THREE.CylinderGeometry(0.014,0.022,0.031,10),black,x,y,z);
    part(new THREE.CylinderGeometry(0.0021,0.0035,h,6),grey,x,y+h/2,z);
    part(new THREE.CylinderGeometry(0.005,0.005,0.012,7),black,x,y+h,z);
  }
  // Pressure probe with a forward-facing opening and an insulated shank.
  part(new THREE.CylinderGeometry(0.004,0.008,0.092,8),grey,1.225,0.621,0);
  part(new THREE.CylinderGeometry(0.0054,0.0054,0.065,8).rotateZ(Math.PI/2),alloy,1.254,0.666,0);
  const geo=mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.43,metalness:0.24});
  const hardware=new THREE.Mesh(geo,mat);
  hardware.name="Camera pod and probes";
  hardware.castShadow=hardware.receiveShadow=true;
  return hardware;
}

export function instrumentPod(car) {
  const yellow = !!((car.num ?? car.slot ?? 0) & 1);
  if(!variants.has(yellow)) variants.set(yellow,components(yellow));
  return variants.get(yellow).clone();
}
