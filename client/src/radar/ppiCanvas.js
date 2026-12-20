import { PHYSICS, DEG2RAD } from '../../../shared/protocol.mjs';

const { RADAR_RANGE, ENGAGE_RANGE } = PHYSICS;
const TAU = Math.PI * 2;
const green = '#66ffac';
const red = '#ff6673';
const cyan = '#64e7ff';

function line(ctx, x, y, endX, endY, color) {
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.stroke();
}

function circle(ctx, radius) {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
}

function grid(ctx, r) {
  const background = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  background.addColorStop(0, '#0b302c');
  background.addColorStop(1, '#041918');
  circle(ctx, r);
  ctx.fillStyle = background;
  ctx.fill();
  // Arka 90° köprüüstü ölü bölgesi (taret 270° limitli: -135°..+135°, arka +135°..+225° yasak)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r, Math.PI * 0.25, Math.PI * 0.75);
  ctx.closePath();
  ctx.fillStyle = 'rgba(239, 68, 68, 0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(252, 165, 165, 0.72)';
  ctx.font = '600 9px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('KÖR BÖLGE 90°', 0, r * 0.62);
  ctx.restore();
  for (let i = 0; i < 120; i++) {
    ctx.save();
    ctx.rotate(i * TAU / 120);
    if (i % 15 === 0) line(ctx, 0, 0, 0, -r, '#205048');
    line(ctx, 0, -r, 0, -r + (i % 5 ? 3 : 7), i % 5 ? '#367360' : '#79b59b');
    ctx.restore();
  }
  ctx.textAlign = 'center';
  for (const distance of [300, 600, ENGAGE_RANGE, RADAR_RANGE]) {
    const radius = distance / RADAR_RANGE * r;
    const engage = distance === ENGAGE_RANGE;
    ctx.setLineDash(engage ? [5, 5] : []);
    ctx.strokeStyle = engage ? '#f2a452' : distance === RADAR_RANGE ? '#50ab87' : '#275e51';
    circle(ctx, radius);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = engage ? '#ffc076' : '#8bbbaa';
    ctx.fillText(distance + ' m', -radius * 0.55, radius * 0.835 - 2);
  }
  ctx.fillStyle = '#a6dcca';
  ctx.fillText('N 0°', 0, -r - 7);
  ctx.fillText('S 180°', 0, r + 15);
  for (const [direction, x] of [['E 90°', r - 19], ['W 270°', -r + 24]]) {
    ctx.fillStyle = '#041918';
    ctx.fillRect(x - 19, -17, 38, 13);
    ctx.fillStyle = '#a6dcca';
    ctx.fillText(direction, x, -7);
  }
}

function sweep(ctx, r, angle) {
  const glow = ctx.createConicGradient(angle, 0, 0);
  glow.addColorStop(0.81, '#39ff8700');
  glow.addColorStop(1, '#39ff8759');
  ctx.fillStyle = glow;
  circle(ctx, r);
  ctx.fill();
  ctx.save();
  ctx.shadowColor = green;
  ctx.shadowBlur = 6;
  line(ctx, 0, 0, Math.cos(angle) * r, Math.sin(angle) * r, green);
  ctx.restore();
}

function wind(ctx, { windX, windZ }, half) {
  const speed = Math.hypot(windX, windZ);
  ctx.save();
  ctx.translate(half - 33, 21 - half);
  ctx.fillStyle = cyan;
  ctx.fillText(speed.toFixed(1) + ' m/s', 0, 23);
  if (speed) {
    ctx.rotate(Math.atan2(windX, -windZ));
    ctx.lineWidth = 2;
    line(ctx, 0, 10, 0, -10, cyan);
    line(ctx, -5, -4, 0, -10, cyan);
    line(ctx, 5, -4, 0, -10, cyan);
  }
  ctx.restore();
}

function marker(ctx, { t, x, y, locked, friend, color }, time, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  if (friend) ctx.fillRect(-4, -4, 8, 8);
  else {
    line(ctx, 0, 0, t.vx * scale * 2, t.vz * scale * 2, color);
    ctx.save();
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }
  if (locked) {
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(time * 6);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      line(ctx, -11, -5, -11, -11, red);
      line(ctx, -11, -11, -5, -11, red);
    }
  }
  ctx.restore();
}

function label(ctx, { t, x, y, locked, friend, color }, half, occupied) {
  const lines = [t.callsign || '#' + t.id];
  if (friend) lines.push('IFF OK');
  else lines.push(`↑${Math.round(t.y)}m · ${Math.round(t.distance)}m`);
  if (locked) lines.push('LOCKED');
  const w = Math.min(half - 18, Math.ceil(Math.max(...lines.map(s => ctx.measureText(s).width))) + 8);
  const h = lines.length * 12 + 4;
  const left = x - w - 15;
  const right = x + 15;
  const candidates = [];
  for (const top of [y - h / 2, y - h - 14, y + 14]) {
    for (const start of [right, left, x - w / 2]) {
      const a = Math.max(3 - half, Math.min(half - w - 3, start));
      const b = Math.max(19 - half, Math.min(half - h - 19, top));
      const overlap = occupied.some(box => a < box.x + box.w && a + w > box.x &&
        b < box.y + box.h && b + h > box.y);
      candidates.push({ x: a, y: b, w, h, overlap });
    }
  }
  const box = candidates.find(c => !c.overlap) || candidates[0];
  occupied.push(box);
  ctx.fillStyle = '#031214dc';
  ctx.fillRect(box.x, box.y, w, h);
  ctx.fillStyle = color;
  lines.forEach((s, i) => ctx.fillText(s, box.x + w / 2, box.y + 11 + 12 * i, w - 6));
}

function draw(ctx, half, state, time) {
  const r = half - 21;
  const scale = r / RADAR_RANGE;
  ctx.clearRect(-half, -half, half * 2, half * 2);
  ctx.font = 'bold 10px Consolas, monospace';
  grid(ctx, r);
  sweep(ctx, r, time * TAU / 4);
  if (!state) return;
  const { turret } = state.ship;
  const yaw = turret.worldYawDeg * DEG2RAD;
  line(ctx, 0, 0, r * Math.sin(yaw), -r * Math.cos(yaw), turret.firing ? '#ffba52' : '#bfffee');
  ctx.fillStyle = green;
  circle(ctx, 4);
  ctx.fill();
  wind(ctx, state.environment, half);
  const inRange = p => Math.hypot(p.x, p.z) <= RADAR_RANGE;
  const tracks = state.targets.filter(inRange).map(t => {
    const friend = t.iffStatus === 'FRIEND';
    return { t, x: t.x * scale, y: t.z * scale, locked: t.id === turret.lockedTargetId,
      friend, color: friend ? cyan : red };
  });
  const occupied = tracks.map(({ x, y }) => ({ x: x - 12, y: y - 12, w: 24, h: 24 }));
  occupied.push({ x: half - 68, y: -half, w: 68, h: 48 });
  for (const track of tracks) label(ctx, track, half, occupied);
  for (const track of tracks) marker(ctx, track, time, scale);
  ctx.fillStyle = '#ffed75';
  for (const p of state.projectiles) {
    if (inRange(p)) ctx.fillRect(p.x * scale - 2, p.z * scale - 2, 4, 4);
  }
}

export function createScope(canvas) {
  const ctx = canvas.getContext('2d');
  let state, frame, half = 0;
  function scheduleDraw() {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (half > 30) draw(ctx, half, state, state?.simTime ?? 0);
    });
  }
  const observer = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    half = width / 2;
    if (!width) return;
    const pixels = Math.round(width * window.devicePixelRatio);
    canvas.width = canvas.height = pixels;
    ctx.setTransform(pixels / width, 0, 0, pixels / width, pixels / 2, pixels / 2);
    scheduleDraw();
  });
  observer.observe(canvas);
  return {
    update(next) {
      state = next;
      scheduleDraw();
    },
    dispose() {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
