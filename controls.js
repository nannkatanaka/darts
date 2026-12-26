'use strict';

function installControls(board, hooks) {
  const surface = board.closest('main');
  const gesture = board.querySelector('#gesture');
  const guide = gesture.querySelector('#guide-line');
  const path = gesture.querySelector('#flick-track');
  const arrow = gesture.querySelector('#flick-tip');
  const range = Darts.board.edge * 2;
  const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
  let active, frame, selecting = false, keyboardAngle = 0;

  function clear() {
    cancelAnimationFrame(frame);
    const id = active?.id;
    active = undefined;
    if (id != null && board.hasPointerCapture(id)) board.releasePointerCapture(id);
    board.classList.remove('aiming');
    gesture.setAttribute('hidden','');
    selecting = false;
    keyboardAngle = 0;
  }

  function cancel(explain = false) {
    if (!active && !selecting) return;
    clear();
    hooks.cancel(explain);
  }

  function begin(origin, input) {
    active = { ...input, origin, samples: [origin], started: performance.now() };
    board.classList.add('aiming');
    gesture.removeAttribute('hidden');
    guide.setAttribute('transform', 'translate(' + origin.x + ' ' + origin.y + ')');
    path.removeAttribute('d');
    arrow.setAttribute('visibility','hidden');
    hooks.begin(input.key ? 'keyboard' : 'pointer', input.onDart ? origin : null);
  }

  function show(point, hit, angle) {
    const {origin, samples, key} = active;
    const radians = angle * Math.PI/180;
    const x = point.x + 20*Math.sin(radians);
    const y = point.y - 20*Math.cos(radians);
    const line = key ? [origin, point] : samples;
    path.setAttribute('d',line.map((v,i)=>(i ? 'L':'M')+v.x.toFixed(2)+' '+v.y.toFixed(2)).join(' '));
    arrow.setAttribute('visibility', hit || key ? 'visible' : 'hidden');
    arrow.setAttribute('transform','translate(' + x + ' ' + y + ') rotate(' + angle + ')');
    hooks.hold(point, hit, angle);
  }

  function pointOf(event, rect) {
    return {
      x: ((event.clientX-rect.left)/rect.width - .5)*range,
      y: ((event.clientY-rect.top)/rect.height - .5)*range,
      t: event.timeStamp,
    };
  }

  function sample(event) {
    const {samples,rect} = active;
    for (const raw of event.getCoalescedEvents?.() ?? []) {
      ThrowAim.add(samples,pointOf(raw,rect));
    }
    const point = pointOf(event,rect);
    // Ignore a tiny coordinate change when a fingertip lifts from the glass.
    const last = samples.at(-1);
    if (event.type !== 'pointerup' || Math.hypot(last.x-point.x,last.y-point.y) > 2.5) {
      ThrowAim.add(samples,point);
    }
    return ThrowAim.flick(samples,event.timeStamp,hooks.level());
  }

  function release(hit) {
    if (!hit) return cancel(true);
    clear();
    hooks.fire(hit);
  }

  // Capture across the board edge. Starting on the illustrated dart or the
  // space below the board uses the same velocity and direction as the face.
  surface.addEventListener('pointerdown',event => {
    if (event.button !== 0 || !event.isPrimary || active || event.target.closest('button,nav')) return;
    if (!hooks.canBegin()) return;
    event.preventDefault();
    board.focus({preventScroll:true});
    const rect = board.getBoundingClientRect();
    board.setPointerCapture(event.pointerId);
    const origin = pointOf(event,rect);
    begin(origin,{id:event.pointerId,rect,onDart:event.target.id === 'ready'});
    show(origin,null,0);
  });

  board.addEventListener('pointermove',event => {
    if (event.pointerId !== active?.id) return;
    const hit = sample(event);
    const point = active.samples.at(-1);
    const dx=point.x-active.origin.x, dy=active.origin.y-point.y;
    const angle = hit?.angle ?? clamp(Math.atan2(dx,Math.max(24,dy))*180/Math.PI,-60,60);
    show(point,hit,angle);
    cancelAnimationFrame(frame);
    if (!hit) return;
    // There is no automatic motion or timed shot. Clear the live reading
    // once the player stops the flick, without spending a dart.
    const moved = performance.now();
    function idle(now) {
      const age = now - moved;
      if (age > 50) {
        const estimate = ThrowAim.flick(active.samples,point.t + age,hooks.level());
        show(point,estimate,angle);
      }
      if (age < ThrowAim.stopDelay) frame = requestAnimationFrame(idle);
    }
    frame=requestAnimationFrame(idle);
  });

  board.addEventListener('pointerup',event => {
    if (event.pointerId !== active?.id) return;
    const hit = sample(event);
    if (hit) hooks.hold(active.samples.at(-1),hit,hit.angle);
    release(hit);
  });
  for (const type of ['pointercancel','lostpointercapture']) {
    board.addEventListener(type,event => { if (event.pointerId === active?.id) cancel(); });
  }

  function keyboardFrame(now) {
    const hit = ThrowAim.keyboard(hooks.level(), now-active.started, keyboardAngle);
    const distance = 20 + (hit?.power ?? 0)*.8;
    const angle = keyboardAngle*Math.PI/180;
    show({x:Math.sin(angle)*distance, y:active.origin.y-Math.cos(angle)*distance},hit,keyboardAngle);
    frame = requestAnimationFrame(keyboardFrame);
  }

  document.addEventListener('keydown',event => {
    if (document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') return cancel();
    if (event.target.closest('button') || (active && !active.key)) return;
    const turn = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const launch = event.code === 'Space' || event.code === 'Enter';
    if (!turn && !launch) return;
    event.preventDefault();
    if ((!turn && event.repeat) || !hooks.canBegin()) return;
    board.focus({preventScroll:true});
    if (turn) {
      keyboardAngle = clamp(keyboardAngle + turn * (event.shiftKey ? .5 : 2),-50,50);
      if (!active) {
        selecting = true;
        hooks.turn(keyboardAngle);
      }
    } else if (!active) {
      begin({x:0,y:161},{key:event.code});
      keyboardFrame(active.started);
    }
  });
  document.addEventListener('keyup',event => {
    if (active?.key && event.code === active.key) {
      release(ThrowAim.keyboard(hooks.level(),performance.now()-active.started,keyboardAngle));
    }
  });
  for (const target of [window,board]) target.addEventListener('blur',()=>cancel());
  window.addEventListener('resize',()=>cancel());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
  return {clear,cancel};
}
