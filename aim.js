// Positions use the same 428-unit square as the scoring face. Time is in ms.
// A stationary hold has no power and the press location never aims the dart.
const ThrowAim = (() => {
  'use strict';

  const diameter = 428;
  const centreSpeed = 1.85 * diameter / 1000;
  const sampleWindow = 105;
  const stopDelay = 130;
  const minRise = 18;
  const gains = {
    normal: { speed: 22, angle: 200 },
    hard:   { speed: 30, angle: 275 },
    expert: { speed: 38, angle: 355 },
  };
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  // Keep timestamps from the input device rather than counting rendered frames.
  // Drop duplicate positions (including the extra sample on many pointerups).
  function add(samples, point) {
    const last = samples.at(-1);
    if (last) {
      if (point.t < last.t || (point.x === last.x && point.y === last.y)) return;
      if (point.t === last.t) {
        if (samples.length > 1) samples[samples.length-1] = point;
        return;
      }
    }
    samples.push(point);
    while (samples.length > 2 && samples[1].t < point.t - sampleWindow - stopDelay) samples.shift();
  }

  // Resample at equal time intervals before fitting a line. This keeps a packet
  // of high-frequency touch events from outweighing the rest of the flick.
  function velocity(samples, now) {
    if (samples.length < 2) return null;
    const end = samples.at(-1);
    const age = Math.max(0, now - end.t);
    if (age >= stopDelay) return null;
    let i = samples.length - 2;
    const cutoff = end.t - sampleWindow;
    while (i > 0 && samples[i].t > cutoff) i--;
    // A long pause before an actual stroke is not part of that stroke.
    if (i < samples.length - 2 && samples[i+1].t - samples[i].t > sampleWindow) i++;
    // A player may draw back before throwing. Fit only the upward follow-through.
    for (let j=i+1; j<samples.length-1; j++) {
      if (samples[j].y > samples[i].y) i=j;
    }
    const start = Math.max(cutoff, samples[i].t);
    const duration = end.t - start;
    if (duration <= 0) return null;

    const steps = 8;
    let sx = 0, sy = 0, weights = 0, firstY, recentY;
    for (let j=0; j<=steps; j++) {
      const t = start + duration * j / steps;
      while (i < samples.length - 2 && samples[i+1].t < t) i++;
      const a = samples[i], b = samples[i+1];
      const u = clamp((t-a.t)/(b.t-a.t), 0, 1);
      const x = a.x + (b.x-a.x)*u, y = a.y + (b.y-a.y)*u;
      const weight = j - steps/2;
      sx += x * weight;
      sy += y * weight;
      weights += weight*weight;
      if (j === 0) firstY = y;
      if (j === 6) recentY = y;
    }
    // A tap, a downward reversal, or a mostly horizontal swipe is not a throw.
    if (firstY-end.y < minRise || end.y-recentY > 2 || sy >= 0 || Math.abs(sx) > -sy*2) return null;
    const decay = clamp((stopDelay-age)/80, 0, 1);
    const factor = steps * decay / (weights * Math.max(duration, 8));
    const vx = sx*factor, vy = sy*factor;
    if (Math.hypot(vx,vy) < centreSpeed * .18) return null;
    return {vx,vy};
  }

  // A fixed elevation with variable launch speed. The calibrated power scale
  // spans the board and its surround, with 50 exactly at bull height.
  function project(level, power, angle) {
    power = clamp(power,0,100);
    const x = gains[level].angle * Math.tan(angle*Math.PI/180);
    const rise = 370;
    const gravity = 9810;
    const drop = rise + (50-power)*4;
    const time = Math.sqrt(2*drop/gravity);
    const y = drop - rise;
    // Keep extreme misses on the visible surround without turning one into a hit.
    const scale = Math.min(1,207/Math.hypot(x,y));
    return {x:x*scale, y:y*scale, power, angle, drop, duration:time*1000};
  }

  function flick(samples, now, level) {
    const motion = velocity(samples,now);
    if (!motion) return null;
    const {vx,vy} = motion;
    const angle = Math.atan2(vx,-vy)*180/Math.PI;
    const ratio = Math.hypot(vx,vy)/centreSpeed;
    const power = 50 + gains[level].speed * Math.log2(ratio);
    return project(level,power,angle);
  }

  function keyboard(level, held, angle) {
    if (held < 85) return null;
    const duration = {normal:1400,hard:1100,expert:870}[level];
    return project(level,100*(held-85)/duration,angle);
  }

  // The dart recedes in perspective. Faster throws spend less time falling.
  function flight(pose, hit, tilt, progress) {
    const t = clamp(progress,0,1);
    const depth = .38 + .62*t;
    const along = t/depth;
    const arc = .30 * hit.drop * t * (1-t) / depth;
    return {
      x: pose.x + (hit.x-pose.x)*along,
      y: pose.y + (hit.y-pose.y)*along - arc,
      width: pose.width + (.19-pose.width)*along,
      tilt: pose.tilt + (tilt-pose.tilt)*t,
    };
  }

  return { add, velocity, flick, project, flight, keyboard, stopDelay, centreSpeed };
})();

if (typeof module === 'object') module.exports = ThrowAim;
