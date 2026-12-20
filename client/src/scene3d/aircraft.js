import * as T from 'three';
import { box, drum, hull, light, mesh, paint, place, release } from './parts.js';

function createJet(scene, friend) {
  const root = place(scene,new T.Group());
  const jet = place(root,new T.Group());
  const color = light(friend ? 0x26e7ff : 0xff3731);
  const body = paint(friend ? 0x668eae : 0x605e6c);
  const metal = paint(0x242b39);
  // Object3D.lookAt yerel +Z eksenini hıza çevirir.
  drum(jet,body,0,0,0,.55,10,1.04).rotation.x = Math.PI/2;
  drum(jet,metal,0,0,6.5,.02,3,.55).rotation.x = Math.PI/2;
  mesh(jet,new T.SphereGeometry(1,12,8),metal,0,.61,2.1).scale.set(.51,.57,1.82);
  hull(jet,body,[[-3,6.5],[-1,6.5],[3.6,.5]],-.14,.14);
  hull(jet,body,[[-6,3.3],[-5,3.3],[-3,.5]],-.06,.12);
  for (const side of [-1,1]) {
    const fin = box(jet,body,side*1.17,1,-4.4,.23,2.75,1.58);
    fin.rotation.set(-.47,0,-.29*side);
    box(jet,color,side*1.51,2.12,-4.95,.31,.3,1.6);
    box(jet,color,side*6.3,0,-2,.47,.32,2.12);
    drum(jet,metal,side*.66,0,-4.8,.6,1.9,.53).rotation.x=Math.PI/2;
    drum(jet,light(0xffb446),side*.66,0,-5.81,.44,.2).rotation.x=Math.PI/2;
    mesh(jet,new T.OctahedronGeometry(1),light(0xff6937),side*.66,0,-6.27).scale.set(.37,.37,1.04);
  }
  if (friend) box(jet,light(0x35ff8a),0,1.02,0,.48,.36,.78);
  const badge = place(root,new T.Group());
  mesh(badge,new T.RingGeometry(.97,1,48),color);
  const lock = place(badge,new T.Group());
  for (let i=0;i<4;i++) {
    mesh(lock,new T.RingGeometry(1.18,1.25,10,1,i*Math.PI/2+.38,.82),light(0xff7a2c));
  }
  return {root,jet,badge,lock,friend};
}

export function createAircraft(scene) {
  const jets = new Map();
  const ahead = new T.Vector3();
  function update(targets,lockId,alpha,time) {
    for (const [id,model] of jets) {
      if (!targets.some(t => t.id===id && (t.iffStatus==='FRIEND')===model.friend)) {
        release(model.root);
        jets.delete(id);
      }
    }
    for (const t of targets) {
      if (!jets.has(t.id)) {
        const model = createJet(scene,t.iffStatus==='FRIEND');
        model.root.position.copy(t);
        jets.set(t.id,model);
      }
      const model = jets.get(t.id);
      const {root,jet,lock} = model;
      root.position.lerp(t,alpha);
      ahead.set(t.vx,t.vy,t.vz);
      if (ahead.lengthSq()>0) {
        const heading = Math.atan2(t.vx, t.vz);
        if (model.prevHeading !== undefined && alpha < 1) {
          let dH = ((heading - model.prevHeading + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
          const targetBank = Math.max(-0.95, Math.min(0.95, -dH * 14));
          model.bank = (model.bank || 0) + (targetBank - (model.bank || 0)) * Math.min(1, alpha * 0.6);
        } else {
          model.bank = 0;
        }
        model.prevHeading = heading;
        jet.lookAt(ahead.add(root.position));
        if (model.bank) jet.rotateZ(model.bank);
      }
      lock.visible = t.id===lockId;
      lock.rotation.z = time*1.6;
    }
    return jets.get(lockId);
  }
  function faceCamera(camera) {
    for (const {badge,root} of jets.values()) {
      badge.quaternion.copy(camera.quaternion);
      badge.scale.setScalar(Math.max(9,root.position.distanceTo(camera.position)*.022));
    }
  }
  return {update,faceCamera};
}
