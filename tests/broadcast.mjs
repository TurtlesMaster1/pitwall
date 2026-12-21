// Run via tests/unit/test_graphics.py to use the browser's vendored Three.
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { adapt, limits, motion, sprayVolume, trackside } from "./broadcast.js";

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
function wake(y) {
  const volume = sprayVolume(null,{value:0},"");
  camera.position.set(0,1,-y);
  const car = {id:1,x:0,y,h:0,v:90};
  for (let frame=0; frame<30; frame++) {
    car.x += car.v/30;
    volume.update([car],camera,0.9,[],1,false);
  }
  const { count, geometry, instanceMatrix } = volume.mesh;
  assert.equal(count,32);
  const data = geometry.attributes.plume.array.slice(0,3*count);
  assert.ok(instanceMatrix.array.every(Number.isFinite));
  assert.ok(data.every(Number.isFinite));
  car.x += 60;
  volume.update([car],camera,0.9,[],1,false);
  assert.equal(volume.mesh.count,0, "a teleport clears old spray");
  car.x += 6;
  volume.update([car],camera,0,[],1,false);
  assert.equal(volume.mesh.count,0, "dry track");
  return data.filter((_,i) => i%3 === 2);
}
assert.deepEqual(wake(0),wake(815), "optical depth is independent of world origin");
assert.deepEqual(wake(0),wake(-630));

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
