import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createOcean } from './ocean.js';
import { createShip } from './ship.js';
import { createAircraft } from './aircraft.js';
import { createEffects } from './effects.js';
import { createArduinoRigOverlay } from './arduinoRigOverlay.js';
import { release } from './parts.js';

export function createScene3D(containerElement) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(51,1,.12,3400);
  const renderer = new T.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,2));
  renderer.domElement.style.display = 'block';
  containerElement.replaceChildren(renderer.domElement);
  const ocean = createOcean(scene);
  const vessel = createShip(scene);
  const aircraft = createAircraft(scene);
  const effects = createEffects(scene);
  const arduinoRig = createArduinoRigOverlay(containerElement);

  const controls = new OrbitControls(camera,renderer.domElement);
  controls.target.set(0,6,0);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 17;
  controls.maxDistance = 220;
  controls.maxPolarAngle = Math.PI*.49;
  const orbit = new T.Vector3(42,19,-31);
  const initialDistance = orbit.distanceTo(controls.target);
  const focus = new T.Vector3();
  const up = new T.Vector3(0,1,0);
  let requested = 'orbit', active;
  function setCamera(mode) {
    if (['orbit','deck','turret','chase'].includes(mode)) requested = mode;
  }
  function aim(locked) {
    const mode = requested==='chase' && !locked ? 'orbit' : requested;
    if (mode!==active) {
      if (active==='orbit') orbit.copy(camera.position);
      controls.enabled = mode==='orbit';
      camera.up.copy(up);
      if (controls.enabled) camera.position.copy(orbit);
      active = mode;
    }
    if (mode==='orbit') {
      controls.update();
      return;
    }
    if (mode==='deck') {
      vessel.ship.localToWorld(camera.position.set(4.8,5.65,1.35));
      vessel.ship.localToWorld(focus.set(-1.6,7.9,-8));
      camera.up.copy(up).applyQuaternion(vessel.ship.quaternion);
    } else if (mode==='turret') {
      vessel.yaw.localToWorld(camera.position.set(0,2.65,1.85));
      vessel.pitch.localToWorld(focus.set(0,0,-65));
    } else {
      locked.jet.localToWorld(camera.position.set(8,9,-31));
      locked.jet.localToWorld(focus.set(0,0,6));
    }
    camera.lookAt(focus);
  }
  function resize() {
    const w = containerElement.clientWidth || 1;
    const h = containerElement.clientHeight || 1;
    camera.aspect = w/h;
    if (!active) {
      orbit.sub(controls.target).setLength(initialDistance*Math.max(1,1.14/camera.aspect))
        .add(controls.target);
    }
    camera.updateProjectionMatrix();
    renderer.setSize(w,h);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(containerElement);
  resize();

  let state, frame, lastFrame, snap = true;
  function update(next) {
    if (!next?.ship) return;
    if (!state || next.simTime<state.simTime || next.simTime-state.simTime>1) {
      effects.reset();
      snap = true;
    }
    state = next;
    effects.receive(state.events,state.simTime);
  }
  function render(now) {
    const dt = (now-(lastFrame ?? now))/1000;
    lastFrame = now;
    if (state) {
      const {simTime,environment,targets,projectiles,ship} = state;
      const alpha = snap || environment.paused ? 1 : 1-Math.exp(-dt*23);
      snap = false;
      ocean(simTime,environment.seaState);
      vessel.update(state,simTime,alpha);
      arduinoRig.update(state,simTime,alpha);
      const locked = aircraft.update(targets,ship.turret.lockedTargetId,alpha,simTime);
      effects.draw(projectiles,simTime,alpha);
      aim(locked);
      aircraft.faceCamera(camera);
      renderer.render(scene,camera);
    }
    frame = requestAnimationFrame(render);
  }
  frame = requestAnimationFrame(render);
  return {
    update,setCamera,resize,
    dispose() {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      arduinoRig.dispose();
      effects.reset();
      release(scene);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
