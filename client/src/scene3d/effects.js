import * as T from 'three';
import { light, mesh, place, release } from './parts.js';

function explode(scene,event,start) {
  const root = place(scene,new T.Group(),event.x,event.y,event.z);
  const fire = mesh(root,new T.IcosahedronGeometry(1,1),
    new T.MeshBasicMaterial({color:0xffee99,transparent:true,depthWrite:false}));
  const flash = place(root,new T.PointLight(0xff8b31,0,75));
  const rays = [];
  for (let i=0;i<68;i++) {
    const dir = new T.Vector3().randomDirection().multiplyScalar(.4+Math.random());
    rays.push(...dir.toArray(),...dir.multiplyScalar(.75).toArray());
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(rays,3));
  const sparks = place(root,new T.LineSegments(geometry,
    new T.LineBasicMaterial({color:0xffac38,transparent:true})));
  const size = event.kind==='KILL' ? 18 : 8;
  return time => {
    const t = (time-start)/1.1;
    if (t>=1) {
      release(root);
      return false;
    }
    fire.scale.setScalar(size*Math.sqrt(t));
    fire.material.color.setRGB(1,.8*(1-t)**4,.08*(1-t));
    fire.material.opacity = (1-t)**2;
    flash.intensity = 4500*Math.max(0,1-t*5);
    sparks.scale.setScalar(size*t*2.7);
    sparks.position.y = -6*t*t;
    sparks.material.opacity = 1-t;
    return true;
  };
}

export function createEffects(scene) {
  const seen = new Set();
  let bursts = [];
  const tracers = new Map();
  const velocity = new T.Vector3();
  const unitZ = new T.Vector3(0,0,1);
  function reset() {
    for (const burst of bursts) burst(Infinity);
    bursts = [];
    seen.clear();
    for (const tracer of tracers.values()) release(tracer);
    tracers.clear();
  }
  function receive(events,time) {
    for (const e of events) {
      if (seen.has(e.id) || (e.kind!=='HIT' && e.kind!=='KILL')) continue;
      seen.add(e.id);
      bursts.push(explode(scene,e,time));
    }
  }
  function draw(projectiles,time,alpha) {
    bursts = bursts.filter(burst => burst(time));
    for (const [id,tracer] of tracers) {
      if (!projectiles.some(p=>p.id===id)) {
        release(tracer);
        tracers.delete(id);
      }
    }
    for (const p of projectiles) {
      if (!tracers.has(p.id)) {
        const tracer = mesh(scene,new T.CylinderGeometry(.14,.045,1,6)
          .rotateX(Math.PI/2).translate(0,0,-.5),light(0xffc024));
        mesh(tracer,new T.SphereGeometry(.2,6,4),light(0xfffdb2)).scale.z=.05;
        tracer.position.copy(p);
        tracers.set(p.id,tracer);
      }
      const tracer = tracers.get(p.id);
      // Mock akışında aynı kimlik namluya geri dönebilir.
      tracer.position.lerp(p,tracer.position.distanceToSquared(p)>14400 ? 1 : alpha);
      velocity.set(p.vx,p.vy,p.vz);
      tracer.scale.z = Math.max(1,velocity.length()*.035);
      tracer.quaternion.setFromUnitVectors(unitZ,velocity.normalize());
    }
  }
  return {receive,draw,reset};
}
