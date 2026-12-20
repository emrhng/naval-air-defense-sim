import assert from 'node:assert/strict';
import * as T from 'three';
import { anglesToDir, shipLocalToWorld, PHYSICS } from '../../../shared/protocol.mjs';
import { createScene3D } from './index.js';
import { createShip } from './ship.js';
import { createEffects } from './effects.js';
import { createAircraft } from './aircraft.js';
import { release } from './parts.js';

assert.equal(typeof createScene3D,'function');
const scene = new T.Scene();
const vessel = createShip(scene);
const forward = new T.Vector3(0,0,-1);
const rotation = new T.Quaternion();
for (const [yaw,pitch,roll,tilt] of [[0,0,0,0],[90,0,0,0],[0,45,0,0],[-35,22,8,-6]]) {
  const turret = {localYawDeg:yaw,localPitchDeg:pitch,firing:false};
  vessel.update({ship:{rollDeg:roll,pitchDeg:tilt,turret},environment:{windX:0,windZ:0}},0);
  const expected = shipLocalToWorld(anglesToDir(yaw,pitch),roll,tilt);
  const actual = forward.clone().applyQuaternion(vessel.pitch.getWorldQuaternion(rotation));
  assert.ok(actual.distanceTo(expected)<1e-9);
  const origin = vessel.pitch.getWorldPosition(new T.Vector3());
  assert.ok(origin.distanceTo(shipLocalToWorld(PHYSICS.TURRET_OFFSET,roll,tilt))<1e-9);
}
release(vessel.ship);

const planes = createAircraft(scene);
const t = {id:4,x:30,y:80,z:20,vx:1,vy:2,vz:-3,iffStatus:'HOSTILE'};
const model = planes.update([t],4,1,0);
assert.ok(model.jet.getWorldDirection(new T.Vector3()).distanceTo(new T.Vector3(1,2,-3).normalize())<1e-9);
assert.equal(planes.update([{...t,x:50}],-1,.5,1),undefined);
assert.equal(model.root.position.x,40);
assert.equal(model.lock.visible,false);
planes.update([],-1,1,2);
assert.equal(scene.children.length,0);

const effects = createEffects(scene);
const events = [{...t,id:1,kind:'HIT'},{...t,id:2,kind:'KILL'}];
effects.receive(events,0);
effects.receive(events,.05);
assert.equal(scene.children.length,2);
effects.draw([t],.3,1);
assert.equal(scene.children.length,3);
effects.draw([],2,1);
effects.receive(events,2);
assert.equal(scene.children.length,0);
effects.reset();
effects.receive(events,0);
assert.equal(scene.children.length,2);
effects.reset();
assert.equal(scene.children.length,0);
console.log('scene3d PASS');
