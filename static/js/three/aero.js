// Close-range carbon and fasteners in NOVA's local frame (metres).
// The front upright rotates around its own kingpin. The wing and floor
// travel with the sprung body. Each assembly is a single shared mesh.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { bodyGeometry } from "./bodywork.js";

const carbon=0x1c1c20, edge=0x414149, dark=0x090b0e, alloy=0x908c85;
const finish=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.49,metalness:0.28});
const bodies=new WeakMap(), uprights=new Map();

function assembly() {
  const pieces=[], colour=new THREE.Color(), up=new THREE.Vector3(0,1,0);
  function part(g,tint,x=0,y=0,z=0) {
    colour.setHex(tint);
    const n=g.attributes.position.count;
    const rgb=new THREE.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++) rgb.setXYZ(i,colour.r,colour.g,colour.b);
    g.setAttribute("color",rgb);
    g.translate(x,y,z);
    pieces.push(g);
  }
  function rod(from,to,r,tint,tip=r) {
    const a=new THREE.Vector3(...from), b=new THREE.Vector3(...to);
    const d=b.clone().sub(a);
    const geo=new THREE.CylinderGeometry(tip,r,d.length(),6,1);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d.normalize()));
    a.lerp(b,0.5);
    part(geo,tint,a.x,a.y,a.z);
  }
  // A profiled carbon sheet with thickness along Z.
  function plate(path,z,width,tint) {
    const outline=new THREE.Shape(path.map(([x,y])=>new THREE.Vector2(x,y)));
    const solid=new THREE.ExtrudeGeometry(outline,{depth:width,bevelEnabled:false});
    part(mergeVertices(solid),tint,0,0,z-width*0.5);
    solid.dispose();
  }
  function finishGeometry() {
    const result=mergeGeometries(pieces);
    for(const g of pieces) g.dispose();
    return result;
  }
  return {part,rod,plate,finishGeometry};
}

function bodyFittings(design) {
  const {part,rod,plate,finishGeometry}=assembly();
  for(const side of [-1,1]) {
    // Slot-gap separators connect the four individual aerofoils, leaving
    // the daylight between them clear. The tips sweep back outboard.
    for(const [span,x,y] of [[0.40,2.49,0.097],[0.65,2.482,0.103],[0.836,2.474,0.108]]) {
      const z=side*span;
      const sweep=span>0.8 ? -0.012 : 0;
      const h=span>0.8 ? -0.019 : 0;
      for(const [u,v] of [[x,y],[x-0.14,0.154],[x-0.246+sweep,0.23+h]]) {
        plate([[u+0.022,v-0.012],[u+0.026,v+0.016],[u-0.021,v+0.027],[u-0.003,v-0.009]],z,0.009,carbon);
        part(new THREE.BoxGeometry(0.006,0.008,0.014),alloy,u+0.012,v+0.01,z);
      }
    }
    // Screw jack at the inboard end of each flap.
    const z=0.371*side;
    rod([2.355,0.162,z],[2.203,0.30,z],0.013,edge,0.008);
    rod([2.215,0.29,z],[2.185,0.333,z],0.005,alloy);
    rod([2.20,0.314,z],[2.188,0.339,z],0.011,carbon);
    // Scuff strip, endplate foot, flick and fastener line.
    plate([[2.12,0.03],[2.817,0.03],[2.826,0.066],[2.73,0.052],[2.32,0.053],[2.12,0.076]],
      side*0.981,0.009,carbon);
    plate([[2.123,0.039],[2.806,0.034],[2.786,0.042],[2.29,0.052],[2.124,0.073]],
      side*0.983,0.032,edge);
    plate([[2.122,0.203],[2.175,0.223],[2.385,0.164],[2.498,0.122],[2.271,0.17],[2.124,0.178]],
      side*0.987,0.015,carbon);
    for (const [x,y] of [[2.16,0.2],[2.273,0.185],[2.38,0.149],[2.23,0.046],[2.674,0.041]])
      part(new THREE.CylinderGeometry(0.005,0.006,0.01,6).rotateX(Math.PI/2),alloy,x,y,0.995*side);
    // Lower floor-edge wing. Short tabs make the slot a physical opening.
    plate([[0.282,0.081],[0.214,0.071],[-0.66,0.087],[-0.988,0.107],[-1.226,0.147],
      [-1.13,0.146],[-0.93,0.116],[-0.61,0.102],[0.22,0.088],[0.318,0.123]],
      0.825*side,0.019,carbon);
    for(const [x,y] of [[0.206,0.082],[-0.225,0.089],[-0.648,0.098],[-1.104,0.132]])
      part(new THREE.BoxGeometry(0.038,0.009,0.075).rotateZ(-0.17),edge,x,y,0.797*side);
    // Tension stay to the top of the rear floor and its stud.
    rod([-1.374,0.388,0.232*side],[-1.196,0.19,0.773*side],0.005,edge);
    rod([-1.216,0.202,0.741*side],[-1.196,0.19,0.778*side],0.008,alloy);
    // Outboard pushrod clevises and the short exposed sections of
    // polished link between the composites and machined joints.
    rod([1.304,0.513,0.269*side],[1.521,0.218,0.653*side],0.014,carbon,0.01);
    rod([1.507,0.237,0.628*side],[1.529,0.207,0.664*side],0.009,alloy);
    rod([1.727,0.246,0.546*side],[1.688,0.235,0.669*side],0.008,edge,0.006);
    part(new THREE.CylinderGeometry(0.014,0.014,0.026,8),alloy,1.69,0.235,0.66*side);
  }
  // Use exactly the same deformation and transformed normals as the skin.
  return bodyGeometry(finishGeometry(),design);
}

function upright(side) {
  const {part,rod,plate,finishGeometry}=assembly();
  // Coordinates from the lower ball joint. The duct mouth feeds the gap
  // between the brake drum and the inside rim, without spinning with it.
  const z=-0.085*side;
  const rim=[[0.14,0.108],[0.224,0.127],[0.21,0.235],[0.17,0.245],[0.115,0.22]];
  plate(rim,z,0.076,carbon);
  part(new THREE.BoxGeometry(0.006,0.081,0.054).rotateZ(0.125),dark,0.22,0.18,z);
  for(const y of [0.158,0.184,0.21])
    part(new THREE.BoxGeometry(0.011,0.003,0.052),edge,0.222-(y-0.18)*0.134,y,z);
  // Inboard wheel wake deflector and support following the 360 mm tyre.
  const arch=[];
  for(const r of [0.378,0.369]) for(let i=0;i<=9;i++) {
    const a=0.55+0.142*(r>0.37 ? i : 9-i);
    arch.push([r*Math.cos(a),0.17+r*Math.sin(a)]);
  }
  plate(arch,-0.034*side,0.058,carbon);
  plate([[-0.053,0.344],[0.036,0.322],[0.165,0.505],[0.087,0.54]],-0.047*side,0.008,edge);
  rod([0,0.327,-0.018*side],[0.104,0.519,-0.046*side],0.009,carbon);
  return finishGeometry();
}

export function fitAero(m,design,receive) {
  const add=(group,geometry)=>{
    const mesh=new THREE.Mesh(geometry,finish);
    mesh.receiveShadow=true;
    mesh.matrixAutoUpdate=false;
    receive(mesh);
    group.add(mesh);
    return mesh;
  };
  if(!bodies.has(design)) bodies.set(design,bodyFittings(design));
  const fittings=[add(m.body,bodies.get(design))];
  for(const wheel of m.wheels) if(wheel.front) {
    const side=wheel.k==="FR" ? 1 : -1;
    if(!uprights.has(side)) uprights.set(side,upright(side));
    fittings.push(add(wheel.steer,uprights.get(side)));
  }
  return fittings;
}
