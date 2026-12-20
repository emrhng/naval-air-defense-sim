import * as T from 'three';
import { DEG2RAD, PHYSICS } from '../../../shared/protocol.mjs';
import { box, drum, hull, light, mesh, paint, place } from './parts.js';

export function createShip(scene) {
  const ship = place(scene, new T.Group());
  const steel = paint(0x8196a8), deck = paint(0x384f61), trim = paint(0xbed1d8);
  const black = paint(0x152534), glass = paint(0x102c3a), white = light(0xc8dbe1);
  const amber = light(0xffbc58);
  const stations = [[-24,.07],[-18,2.9],[-10,4.9],[-4,5.45],[12,5.45],[22,4.45]];
  hull(ship, steel, stations, -2.8, 3.22, .72);
  hull(ship, deck, stations, 3.22, 3.4);
  hull(ship, black, stations.map(([z,w]) => [z,w*.89]), -.4,.38,.96);
  hull(ship, steel, [[1,2.45],[4,3.6],[11,3.6],[13,2.8]],3.4,6.85,1.18);
  box(ship, deck, 0,6.98,6,8.5,.26,9.8);
  box(ship, steel, 0,7.6,4.5,6.9,1.1,6.2);
  box(ship, glass, 0,8.55,4.5,7.1,.9,6.25);
  box(ship, trim, 0,9.12,4.5,7.7,.25,6.8);
  for (let x = -3; x <= 3; x++) box(ship, steel,x,8.55,1.34,.1,.95,.11);
  for (const side of [-1,1]) {
    const nav = light(side > 0 ? 0x36ff99 : 0xff3131);
    // Baş güverte korkulukları ve bağlama babaları.
    const rail = place(ship,new T.Group(),side*3.73,3.4,-14);
    rail.rotation.y = side*Math.atan(.25);
    for (const h of [.45,.84]) box(rail,trim,0,h,0,.045,.045,8.25);
    for (let i=-4;i<=4;i+=2) box(rail,trim,0,.42,i,.05,.84,.05);
    for (const z of [-11,-9,11]) {
      drum(ship,black,side*3.65,3.68,z,.16,.55);
      drum(ship,deck,side*3.65,3.98,z,.24,.08);
    }
    for (let i=0; i<6; i++) {
      box(ship, steel,side*3.56,8.55,1.5+i*1.18,.11,.95,.12);
      box(ship, black,side*5.23,2.33,-3+i*2.45,.1,.3,.68);
      box(ship, trim,side*4.95,3.84,-5+i*3.35,.06,.88,.06);
    }
    box(ship, trim,side*4.95,4.26,3.38,.06,.06,16.8);
    box(ship, nav,side*3.89,9.1,1.5,.32,.23,.52);
    box(ship, amber,side*3.64,5.89,6,.12,.12,3.6);
    drum(ship, trim,side*2.65,9.85,6.3,.52,1.3);
    mesh(ship,new T.SphereGeometry(.55,16,10),trim,side*2.65,10.45,6.3);
    box(ship, steel,side*1.45,8.23,9.46,2.1,3,2.5).rotation.x=.22;
    box(ship, black,side*1.45,9.85,9.8,2.18,.44,2.55);
    box(ship, white,side*4,3.43,17,.09,.04,8);
    for (const z of [13,17,21]) box(ship,nav,side*4.23,3.47,z,.12,.08,.28);
    box(ship,white,side*.82,3.44,17,.26,.04,2.5);
    box(ship,trim,side*1.5,3.63,-15,1,.46,2.2);
  }
  box(ship,white,0,3.44,17,1.6,.04,.24);
  mesh(ship,new T.RingGeometry(3,3.14,48),white,0,3.43,17).rotation.x=-Math.PI/2;
  box(ship,white,0,3.44,-12,.11,.04,5);
  drum(ship,steel,0,3.85,-18,.62,.9,.9);

  // Direk, seyir radarı ve rüzgâr tulumu.
  drum(ship, steel,0,11.3,4.8,.48,4.2,1.26);
  drum(ship, black,0,14.8,4.8,.11,4);
  box(ship,deck,0,12,4.8,6,.2,.64);
  box(ship,trim,0,15.1,4.8,4,.12,.18);
  const scanner = place(ship,new T.Group(),0,13.92,4.8);
  box(scanner,trim,0,0,0,4.65,.65,.35);
  box(scanner,black,0,0,-.19,4.36,.43,.06);
  const beacon = drum(ship,light(0xff4141),0,16.92,4.8,.15,.25);
  const sock = place(ship,new T.Group(),0,16.42,4.8);
  for (let i=0;i<5;i++) {
    drum(sock,i%2 ? white : light(0xff652f),0,0,.2+i*.39,.28-i*.03,.4,.31-i*.03).rotation.x=Math.PI/2;
  }

  const {x,y,z} = PHYSICS.TURRET_OFFSET;
  drum(ship, deck,x,3.84,z,2.14,.88,2.56);
  drum(ship, trim,x,4.49,z,1.93,.42);
  // Motor 1 (Yaw): taban dişli halkası + servo motor gövdesi (sağa/sola dönüş)
  const yawMotorColor = paint(0x1f3a4d);
  const servoAccent = light(0x38bdf8);
  drum(ship, yawMotorColor, x, 4.18, z, 2.02, .22);
  box(ship, yawMotorColor, x + 1.95, 4.25, z, .72, .56, .95);
  box(ship, servoAccent, x + 2.33, 4.28, z, .06, .18, .42);

  const yaw = place(ship,new T.Group(),x,y,z);
  drum(yaw, black,0,-1.14,0,1.77,.32);
  box(yaw,steel,0,0,.56,3.1,2.2,2.2);
  box(yaw,trim,0,1.15,.65,2.87,.17,1.96);
  box(yaw,deck,0,0,1.69,2.58,1.72,.15);
  for (let i=-3;i<=3;i++) box(yaw,black,0,i*.18,1.79,1.93,.08,.07);
  box(yaw,deck,0,1.48,.64,1.04,.5,.91);
  box(yaw,light(0x68bcae),0,1.48,.17,.7,.18,.04);
  const pitch = place(yaw,new T.Group());
  const guns = place(pitch,new T.Group());
  const flash = place(guns,new T.Group(),0,0,-4.85);
  // Motor 2 (Pitch): yan elevasyon servo tamburu ve bağlantı kolu (aşağı/yukarı hareket)
  for (const side of [-1,1]) {
    box(yaw,trim,1.34*side,0,-.17,.56,2.05,2.38);
    drum(yaw,deck,1.65*side,0,0,.62,.14).rotation.z=Math.PI/2;
    drum(yaw,yawMotorColor,1.78*side,0,0,.44,.22).rotation.z=Math.PI/2;
    drum(yaw,black,1.90*side,0,0,.20,.10).rotation.z=Math.PI/2;
    box(yaw,servoAccent,1.96*side,0,0,.04,.16,.16);
    for (let i=0;i<4;i++) {
      box(yaw,deck,side*1.63,.69,.12-i*.25,.05,.31,.08).rotation.x=-.28;
    }
    const a = .51*side;
    drum(guns,black,a,0,-2.45,.16,4.85).rotation.x=Math.PI/2;
    drum(guns,deck,a,0,-1.32,.33,2.1).rotation.x=Math.PI/2;
    for (const end of [-4.62,-3.68,-2.5]) {
      drum(guns,steel,a,0,end,.21,.32).rotation.x=Math.PI/2;
    }
    mesh(flash,new T.OctahedronGeometry(1),amber,a,0,-.8).scale.set(.38,.38,1.18);
    mesh(flash,new T.OctahedronGeometry(1),light(0xfffbe1),a,0,-1).scale.set(.21,.21,1.65);
  }
  place(flash,new T.PointLight(0xffac48,36,10),0,0,-.45);
  const beam = new T.Line(new T.BufferGeometry().setFromPoints([
    new T.Vector3(0,0,-4.8),new T.Vector3(0,0,-PHYSICS.RADAR_RANGE),
  ]),new T.LineBasicMaterial({color:0xffb043,transparent:true,opacity:.34}));
  pitch.add(beam);

  let curRoll = 0, curShipPitch = 0, curYaw = 0, curPitch = 15 * DEG2RAD;
  let initialized = false;
  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return a + diff * t;
  }

  function update(state, time, alpha = 1) {
    const {rollDeg,pitchDeg,turret} = state.ship;
    const tgtRoll = -rollDeg * DEG2RAD;
    const tgtShipPitch = pitchDeg * DEG2RAD;
    const tgtYaw = -turret.localYawDeg * DEG2RAD;
    const tgtPitch = turret.localPitchDeg * DEG2RAD;

    if (!initialized || alpha >= 1) {
      curRoll = tgtRoll;
      curShipPitch = tgtShipPitch;
      curYaw = tgtYaw;
      curPitch = tgtPitch;
      initialized = true;
    } else {
      curRoll += (tgtRoll - curRoll) * alpha;
      curShipPitch += (tgtShipPitch - curShipPitch) * alpha;
      // 270° mekanik stoperli Yaw (-135°..+135°): köprüüstünden atlamak yerine doğrusal izler
      curYaw += (tgtYaw - curYaw) * alpha;
      curPitch += (tgtPitch - curPitch) * alpha;
    }

    ship.rotation.set(curShipPitch, 0, curRoll, 'XYZ');
    yaw.rotation.y = curYaw;
    pitch.rotation.x = curPitch;
    const pulse = (time*22)%1;
    flash.visible = turret.firing && pulse<.68;
    flash.scale.z = 1.35 - pulse * 0.6;
    guns.position.z = turret.firing ? .24*(1-pulse)**2 : 0;
    beam.visible = turret.firing;
    scanner.rotation.y = time*2;
    beacon.visible = time%1<.58;
    const {windX,windZ} = state.environment;
    const speed = Math.hypot(windX,windZ);
    sock.rotation.set(1.42/(1+speed*.25)+.08*Math.sin(time*8),Math.atan2(windX,windZ),0,'YXZ');
    sock.scale.z = .4+Math.min(1,speed/28);
  }
  return {ship,yaw,pitch,update};
}
