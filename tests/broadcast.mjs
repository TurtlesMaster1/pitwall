// Run via tests/unit/test_graphics.py to use the browser's vendored Three.
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { adapt, directorShot, limits, motion, sprayVolume, tyreJets, trackside } from "./broadcast.js";

const budget = limits(1920,1080,2,1,false);
assert.equal(budget.max,1);
const gov = { ...budget, ema: 16.67, at: 0 };
let ratio = 1;
for (let i=1; i<=40; i++) ratio = adapt(gov,0.05,i*50,ratio,false);
assert.equal(ratio,budget.min);
assert.equal(adapt(gov,1,3000,ratio,false),ratio);
for (let i=1; i<=540; i++) ratio = adapt(gov,1/60,3000+i*1000/60,ratio,false);
assert.ok(ratio > budget.min && ratio <= budget.max);

const camera = { position: new Vector3() };
function wake(y, water) {
  const time = {value:0}, volume = sprayVolume(null,time);
  camera.position.set(0,1,-y);
  const car = {id:1,x:0,y,h:0,v:90};
  for (let frame=0; frame<40; frame++) {
    time.value += 1/30;
    car.x += car.v/30;
    volume.update([car],camera,0.9,[],1,false,water);
  }
  const { count, geometry, instanceMatrix } = volume.mesh;
  const flow = geometry.attributes.wake.array.slice(0,4*count);
  assert.ok(flow.every(Number.isFinite));
  const center = flow.filter((age,i) => i%4 === 0 && flow[i+3] === 0);
  assert.equal(count - center.length,32,"two tyre streams over the first 48 metres");
  assert.equal(center.filter(age=>age<0.25).length,6,"low sheet below the diffuser");
  assert.ok(center.filter(age=>age>0.5).length >= 8,"the tail merges and fades below the density cutoff");
  assert.ok(flow.some((value,i) => i%4 === 0 && value > 1),"old spray survives at speed");
  const data = geometry.attributes.plume.array.slice(0,3*count);
  assert.ok(instanceMatrix.array.every(Number.isFinite));
  assert.ok(data.every(Number.isFinite));
  car.x += 60;
  volume.update([car],camera,0.9,[],1,false,water);
  assert.equal(volume.mesh.count,0, "a teleport clears old spray");
  car.x += 6;
  volume.update([car],camera,0,[],1,false);
  assert.equal(volume.mesh.count,0, "dry track");
  return data.filter((_,i) => i%3 === 2);
}
assert.deepEqual(wake(0),wake(815), "optical depth is independent of world origin");
assert.deepEqual(wake(0),wake(-630));
const damp = wake(0,()=>0), pooled = wake(0,()=>1);
assert.ok(Math.max(...pooled) > Math.max(...damp)*1.7, "puddles feed denser spray");

const poses = motion();
const car = { id: 42, x: 15, y: 20, h: 0 };
poses.update([{ c: car }]);
car.x = 18;
poses.update([{ c: car }]);
assert.equal(poses.uniforms.carThen.value[0].x,15);
car.x = 90;
poses.update([{ c: car }]);
assert.equal(poses.uniforms.carThen.value[0].x,90);

const track = {s:[0,200],curvature:[0,0],centerline:[[0,0],[50,0]],wall:20};
const shot = trackside(track,(cl,i)=>cl[i],[[[[4,-2],[4,2]],false]]);
const pos = new Vector3(10,0,0);
const frame = shot({id:1,x:10,y:0},[],pos,1.7,0.033);
assert.equal(frame.station.x,50, "reject nearer camera behind a wall");
assert.ok(Number.isFinite(frame.fov));

for (const shot of ["chase","wheel","orbit","cockpit","parade"]) {
  assert.ok(["tv","tcam","rear"].includes(directorShot(shot)),shot);
}
for (const shot of ["tv","tcam","rear","heli","pitwide"]) assert.equal(directorShot(shot),shot);

const blocked = trackside(track,(cl,i)=>cl[i],[[[[4,-2],[4,2],[30,2],[30,-2]],false]]);
assert.equal(blocked({id:1,x:10,y:0},[],pos,1.7,0.033),null,"no view through the pit wall");

const raised = trackside({...track, curvature:[0,0.01]},(cl,i)=>cl[i],[[[[47,-2],[47,2]],false]]);
const bend = raised({id:2,x:37,y:0},[],new Vector3(37,0,0),1.7,1/30);
assert.equal(bend.station.x,50,"a high camera can clear its own fence");
assert.ok(bend.station.y>4.2);

const pan = trackside(track,(cl,i,d)=>[cl[i][0],d],[]);
for (let x=-24; x<=21; x+=3) {
  const rig = pan({id:1,x,y:0,h:0,v:90},[],new Vector3(x,0,0),16/9,1/30);
  assert.ok(Math.abs(rig.station.z)>=track.wall-0.4,"camera remains on the wall");
  const width = Math.tan(rig.fov*Math.PI/360)*Math.hypot(x-rig.station.x,rig.station.z)*16/9;
  assert.ok(width>=4.2,"room for a broadside pass");
}

const clock = {value:0}, water = sprayVolume(null,clock);
const leader = {id:8,x:0,y:0,h:0,v:75};
camera.position.set(0,1,0);
for (let i=0;i<20;i++) {
  clock.value += 0.04;
  leader.x += 3;
  water.update([leader],camera,0.8,[],8,false);
}
leader.v = 0;
clock.value += 0.04;
water.update([leader],camera,0.8,[],8,false);
assert.ok(water.mesh.count > 0,"the cloud survives sudden braking");
let previousDistance = Infinity;
for (let i=0; i<water.mesh.count; i++) {
  const center = new Vector3().fromArray(water.mesh.instanceMatrix.array,i*16+12);
  const d = center.distanceToSquared(camera.position);
  assert.ok(d <= previousDistance,"distant scattering is composited first");
  previousDistance = d;
}
clock.value += 1.7;
water.update([leader],camera,0.8,[],8,false);
assert.equal(water.mesh.count,0,"a stopped car's wake dissipates");

// Droplets carry the water and launch direction from the contact patch,
// even if the car has turned and all four tyres are now on drier tarmac.
const scene = new Scene(), now = {value:0};
const jets = tyreJets(scene,now,true,{ F:[1.8,0.36,0.8], R:[-1.8,0.36,0.78] });
const racer = {id:1,x:0,y:0,h:0,v:60};
jets([{c:racer}],0.9,(x,z)=>Number(x>0 && z<0));
const lines = scene.children[0], trail = lines.material.uniforms.trail.value.image;
assert.equal(lines.geometry.instanceCount,1);
const row = (r,j)=>Array.from(trail.data.slice((r*trail.width+j)*4,(r*trail.width+j+1)*4));
assert.deepEqual(row(1,0),[1,0,0,0]);
now.value += 1/30;
racer.x = 2;
racer.h = 0.1;
jets([{c:racer}],0.9,()=>0);
assert.deepEqual(row(1,0),[0,0,0,0]);
assert.deepEqual(row(1,1),[1,0,0,0]);
assert.deepEqual(row(0,1).map(Math.abs),[0,0,60,0]);
assert.ok(row(0,0)[3] < 0);
now.value += 1/30;
racer.x += 60;
jets([{c:racer}],0.9,()=>0);
assert.deepEqual(row(1,2),[0,0,0,0],"no jets across teleports");
jets([],0,()=>0);
assert.ok(!lines.visible);
