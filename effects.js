const DartEffects = (() => {
  'use strict';

  // A throw has already been scored when it reaches this layer. No drawing,
  // sound, delay or particle seed is used to determine where a dart lands.
  const paint = {
    gold:  ['#ffcf65','#fc7b23','#fff9d9'],
    red:   ['#ff8060','#ff3521','#fff4d1'],
    mint:  ['#81f8cc','#1dcfa5','#e6fff6'],
    ice:   ['#a0e4ff','#489cfc','#f6fcff'],
    plain: ['#f5e7ca','#bd814c','#fffaf2'],
  };
  function cue({dart, card, award, total, count, bust, countdown, checkout, clubMode}) {
    const {points, label} = dart;
    const gain = points > 0 ? (countdown ? '−' : '+') + points : String(points);
    const mark = (title, tone, tier, amount=gain, cheer=false) => ({title,tone,tier,amount,cheer});
    if (bust) return mark('BUST','red',2,'');
    if (checkout) return mark('GAME SHOT','gold',3,'0 LEFT',true);
    if (clubMode) {
      if (dart.finish) return mark(dart.finish==='shanghai'?'SHANGHAI':'CLOSED','gold',3,'GAME SHOT',true);
      if (dart.halved) return mark('HALF IT','red',2,'× ½');
      if (dart.closed) return mark('CLOSED','mint',2,points ? gain : label);
      if (dart.marks) return mark('','ice',0,'+'+dart.marks+' MARK'+(dart.marks===1?'':'S'));
      if (!points) return mark('','plain',0,label==='MISS'?'MISS':'0');
      if (clubMode==='turf') return mark(dart.stolen ? 'STEAL' : 'CLAIM',dart.stolen?'ice':'gold',points,gain,points===3);
      if (clubMode==='bull' && dart.streak>1) return mark('STREAK '+dart.streak,'gold',dart.streak>=3?3:2,gain,dart.streak%3===0);
      if (clubMode==='cricket') return mark('SCORE','gold',2);
    }
    if (award) {
      const headline = award === 'TON 80' ? '180' : award;
      const line = award === 'TON 80' ? 'MAXIMUM' : total + ' PTS';
      return mark(headline,award === 'LOW TON' ? 'mint' : 'gold',3,line,true);
    }
    if (card) {
      if (dart.mine) return mark('BOOM!','red',2, points ? '−'+Math.abs(points) : '0');
      if (card.kind === 'near' && count < 3) return mark('','plain',0,card.raw+' / '+card.goal);
      if (total === 9*card.multiplier && count === 3) return mark('PERFECT','gold',3,'+'+total+' PTS',true);
      if (!points) return mark('','plain',0,label === 'MISS' ? 'MISS' : '0');
      const top = points >= 3*card.multiplier;
      // The face already shows the next target when the previous hit is announced.
      const limit = card.limits?.[count-1];
      const [text, tone] = {
        treasure:['TREASURE','gold'], mine:['SAFE','mint'], hop:['BULL','ice'],
        rings:['CLEAR','mint'], highlow:[limit>0?'HIGH':'LOW','mint'], near:['NICE','gold'],
        pins9:['STRIKE','gold'], relay:['LINK','mint'], mono:['MATCH','ice'], steps9:['LEVEL UP','gold'],
      }[card.kind];
      return mark(top ? text : '', tone, top ? 1 : 0);
    }
    if (label === 'D-BULL') return mark(label,'gold',3,gain,true);
    if (label === 'BULL') return mark(label,'mint',2);
    if (label.startsWith('TRIPLE')) return mark(label,'red',points>=51 ? 3 : 2,gain,points===60);
    if (label.startsWith('DOUBLE')) return mark(label,'ice',1);
    return mark('','plain',0,points ? gain : 'MISS');
  }

  function mount() {
    const $ = id => document.getElementById(id);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const board = $('board'), face = $('target-face'), label = $('callout');
    const canvas = $('impact'), ctx = canvas.getContext('2d');
    const confetti = $('celebration');
    const angle = Math.PI*2;
    const clamp = t=>Math.max(0,Math.min(1,t));
    const percent = n => (50+n/4.28)+'%';
    let frame, hideTimer, finishFrame, trail = [];
    const edge = 256;

    // The callout starts hidden. Get the typeface ready before the first hit
    // and keep one face throughout each animation, even on a slow connection.
    const headlineFont = '1em Anton';
    document.fonts?.load(headlineFont).catch(() => {});

    // Each changed digit turns over once. The accessible text always contains
    // the final score, including if the next throw interrupts the animation.
    function score(next, animate) {
      const el = $('score'), previous = el.textContent, text = String(next);
      el.className = next>=1000 ? 'extra-long' : next>=100 ? 'long' : '';
      if (!animate || reduce.matches) {
        el.textContent = text;
        return;
      }
      if (text === previous) return;
      const cells = Array.from(text, (value,i)=>{
        const cell = document.createElement('span');
        const former = previous.at(i-text.length);
        cell.textContent = value;
        if (former !== value) {
          cell.dataset.old = former || '';
          cell.className = Number(previous)>next ? 'down' : 'up';
          cell.style.animationDelay = (text.length-i-1)*24 + 'ms';
        }
        return cell;
      });
      el.replaceChildren(...cells);
    }

    function clear() {
      cancelAnimationFrame(frame);
      clearTimeout(hideTimer);
      label.hidden = true;
      canvas.hidden = true;
      trail = [];
      for (const el of [label, face, $('bed-light')]) {
        for (const a of el.getAnimations()) a.cancel();
      }
    }

    function surface() {
      if (reduce.matches || !ctx) return;
      const width = Math.min(1664, Math.round(board.clientWidth*512/428*Math.min(2,devicePixelRatio)));
      if (width!==canvas.width || width!==canvas.height) canvas.width = canvas.height = width;
      canvas.hidden = false;
      ctx.setTransform(width/512,0,0,width/512,width/2,width/2);
      ctx.clearRect(-edge,-edge,512,512);
      ctx.lineCap = 'round';
    }

    // Follow the actual flight, with a short exposure behind the dart.
    function streak(pose, time) {
      if (reduce.matches || !ctx) return;
      if (canvas.hidden) surface();
      const radians = pose.tilt*angle/360;
      trail.push({x:pose.x+Math.cos(radians)*pose.width*285,
        y:pose.y+Math.sin(radians)*pose.width*285,time});
      trail = trail.filter(p=>p.time >= time-105);
      ctx.clearRect(-edge,-edge,512,512);
      for (let i=1;i<trail.length;i++) {
        const a=trail[i-1], b=trail[i], t=clamp(1-(time-a.time)/105);
        ctx.beginPath();
        ctx.moveTo(a.x,a.y);
        ctx.lineTo(b.x,b.y);
        ctx.lineWidth=9*t;
        ctx.strokeStyle='rgba(255,193,103,'+t*.26+')';
        ctx.stroke();
        ctx.lineWidth=1.8*t;
        ctx.strokeStyle='rgba(255,246,220,'+t*.93+')';
        ctx.stroke();
      }
    }

    function title(hit, event) {
      const large = !!event.title;
      const ms = [650,715,830,890][event.tier];
      label.classList.toggle('fallback', large && !document.fonts?.check(headlineFont));
      label.hidden = false;
      label.dataset.tier=event.tier;
      label.style.setProperty('--accent',paint[event.tone][0]);
      label.style.setProperty('--deep',paint[event.tone][1]);
      label.querySelector('strong').textContent=event.title;
      label.querySelector('span').textContent=event.amount;
      label.style.left=large ? '50%' : percent(Math.max(-154,Math.min(154,hit.x)));
      label.style.top=large ? (hit.y > 26 ? '27%' : '73%') : percent(hit.y < -105 ? hit.y+50 : hit.y-46);
      label.style.setProperty('--headline',Math.min(.154,1.10/(event.title.length+.5)).toFixed(3));
      if (!reduce.matches) {
        const poses=large ? [
          {opacity:0,transform:'scale(1.7) translateY(-12px)'},
          {opacity:1,transform:'scale(.92)',offset:.15},
          {opacity:1,transform:'scale(1.055)',offset:.25},
          {opacity:1,transform:'scale(1)',offset:.38},
          {opacity:1,transform:'scale(1.025)',offset:.78},
          {opacity:0,transform:'translateY(-13%) scale(.93)'},
        ] : [
          {opacity:0,transform:'scale(.6)'},
          {opacity:1,transform:'scale(1.2) translateY(-10%)',offset:.16},
          {opacity:1,transform:'scale(1) translateY(-24%)',offset:.63},
          {opacity:0,transform:'translateY(-68%)'},
        ];
        label.animate(poses,{duration:ms, easing:'linear',fill:'both'});
      }
      hideTimer=setTimeout(()=>{label.hidden=true;},ms);
    }

    function impact(hit, event) {
      clear();
      title(hit,event);
      if (reduce.matches || !ctx) return;
      const {tier,tone} = event;
      const {x,y} = hit;
      const colors=paint[tone];
      const size=tier ? tier+1 : .7;
      face.style.transformOrigin = percent(x)+' '+percent(y);
      face.animate([
        {transform:'scale(1)'},
        {transform:`scale(${1-.005*size})`,offset:.09},
        {transform:`scale(${1+.016*size})`,offset:.32},
        {transform:'scale(1)'},
      ],{duration:tier ? 390 : 190, easing:'cubic-bezier(.2,.6,.32,1)'});
      const item=$('throws').querySelectorAll('.scored');
      item[item.length-1]?.animate([
        {transform:'translateY(7%)',opacity:.4},{transform:'translateY(-6%)',opacity:1,offset:.4},
        {transform:'none',opacity:1},
      ],{duration:260});
      surface();
      const start=performance.now(), duration=.49+.136*tier;
      const base = Math.atan2(y,x);
      const seed = x*.17+y*.1+start*.0001;
      const sparks=Array.from({length:12+15*tier},(_,i)=>{
        const a=i*2.39996+seed;
        const v=(90+size*97)*(.42+Math.abs(Math.sin(4.18*i+seed))*.71);
        return {vx:Math.cos(a)*v,vy:Math.sin(a)*v-25, life:(.32+(i*17%31)/44)*duration,
          color:colors[i%3], r:.7+(i*11%13)*.09};
      });
      function draw(now) {
        const t=Math.max(0,(now-start)/1000), p=clamp(t/duration);
        ctx.clearRect(-edge,-edge,512,512);
        if(p===1 || reduce.matches){canvas.hidden=true;return}
        ctx.save();
        ctx.globalCompositeOperation='lighter';
        const flare=ctx.createRadialGradient(x,y,0,x,y,36+size*16);
        flare.addColorStop(0,'#fffde4');
        flare.addColorStop(.31,colors[0]+'aa');
        flare.addColorStop(1,colors[1]+'00');
        ctx.globalAlpha=clamp(1-t*4);
        ctx.fillStyle=flare;
        ctx.fillRect(x-110,y-110,220,220);
        // The light runs out from the actual impact then races round the rim.
        for (let i=0;i<1+tier;i++) {
          const k=clamp((p-i*.09)*1.65);
          if(k<=0||k>=1)continue;
          ctx.globalAlpha=(1-k)**1.4;
          ctx.lineWidth=1+(1-k)*1.8;
          ctx.strokeStyle=colors[i%3];
          ctx.beginPath();
          ctx.arc(x,y,5+(33+size*23)*(2*k-k*k),0,angle);
          ctx.stroke();
        }
        if (tier) {
          for(let i=0;i<64;i++){
            const a=i*angle/64+base;
            const travel=Math.min(i,64-i)/32;
            const since=p-travel*.35;
            if (since<0) continue;
            const alpha=clamp(1-since*1.65);
            ctx.globalAlpha=alpha;
            ctx.beginPath();
            ctx.arc(0,0,207,a,a+.068);
            ctx.strokeStyle=since<.12 ? colors[2] : colors[0];
            ctx.lineWidth=1.9+tier*.78;
            ctx.stroke();
            ctx.globalAlpha=alpha*.19;
            ctx.lineWidth=11;
            ctx.strokeStyle=colors[1];
            ctx.stroke();
          }
        }
        for(const s of sparks) {
          const k=t/s.life;
          if (k>=1) continue;
          const drag=(1-Math.exp(-t*3.2))/3.2;
          const u=x+s.vx*drag, v=y+s.vy*drag+156*t*t;
          const tail=.032*(1-k);
          ctx.globalAlpha=Math.min(1,(1-k)*1.6);
          ctx.beginPath();
          ctx.moveTo(u,v);
          ctx.lineTo(u-tail*s.vx,v-tail*(s.vy+310*t));
          ctx.lineWidth=s.r*(1.7-k);
          ctx.strokeStyle=s.color;
          ctx.stroke();
        }
        ctx.restore();
        frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    }

    function stopFinish() {
      cancelAnimationFrame(finishFrame);
      confetti.hidden = true;
    }

    // Two short throws of folding foil from the sides of the table. Leave
    // the central score clear and the rematch button usable throughout.
    function finish(won) {
      clear();
      stopFinish();
      const panel=$('result');
      panel.classList.toggle('won',won);
      if (reduce.matches) return;
      const children=panel.querySelectorAll('#result-title, #result-figure:not([hidden]), #summary > div, #history > div, .party-table tbody tr');
      children.forEach((el,index)=>{
        el.animate([
          {opacity:0,transform:'translateY(10px)'},
          {opacity:1,transform:'translateY(-2px)',offset:.75},
          {opacity:1,transform:'none'},
        ],{duration:260, delay:Math.min(8,index)*46, easing:'ease-out',fill:'backwards'});
      });
      panel.querySelectorAll('.dart-map i').forEach((dot,i)=>{
        dot.animate([{scale:0},{scale:1.6,offset:.68},{scale:1}],
          {duration:190,delay:200+(i%9)*41,fill:'backwards'});
      });
      if(!won) return;
      const c=confetti.getContext('2d');
      if(!c) return;
      const w=innerWidth, h=innerHeight, scale=Math.min(1.6,devicePixelRatio);
      confetti.width=Math.round(w*scale);
      confetti.height=Math.round(h*scale);
      c.setTransform(scale,0,0,scale,0,0);
      const colors=['#ffcd62','#fff4ca','#e88553','#8ed7be','#f5df9f'];
      const pieces=Array.from({length: w<550?94:150},(_,i)=>{
        const side=i%2?1:-1;
        const wave=i*.61803398875%1;
        return {
          x:side===1?0:w, vx:side*(.13+wave*.78)*Math.min(w,h),
          vy:-(.89+(i*.7763%1)*.94)*h, delay:(i%11)*.017,
          rotation:i*2.4, size:3+(i%5)*.67, color:colors[i%colors.length],
        };
      });
      const start=performance.now()+200;
      function animate(now) {
        const seconds=(now-start)*.001;
        if (seconds>2 || !panel.open || reduce.matches) return stopFinish();
        if (seconds>=0) {
          confetti.hidden=false;
          c.clearRect(0,0,w,h);
          for(const bit of pieces){
            const t=seconds-bit.delay;
            if (t<0) continue;
            const x=bit.x+bit.vx*(1-Math.exp(-2.2*t))*.7+Math.sin(bit.rotation+9*t)*8;
            const y=h*.71+bit.vy*t+1.12*h*t*t;
            if(y>h+10 || y< -10) continue;
            const twist=bit.rotation+10*t;
            c.save();
            c.translate(x,y);
            c.rotate(twist);
            c.globalAlpha=clamp((1.65-t)*1.9)*(.56+.4*Math.sin(twist)**2);
            c.fillStyle=bit.color;
            c.fillRect(-bit.size*.5,0,bit.size*Math.cos(twist*1.7),bit.size*1.6);
            c.restore();
          }
        }
        finishFrame=requestAnimationFrame(animate);
      }
      finishFrame=requestAnimationFrame(animate);
    }
    $('result').addEventListener('close',stopFinish);
    return {score,impact,streak,clear,finish};
  }

  return {mount,cue};
})();

if (typeof module === 'object') module.exports = DartEffects;
