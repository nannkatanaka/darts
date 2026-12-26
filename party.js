// A match deals its cards once. Looking at the board, taking aim and handing
// the phone to another player never advance the draw.
const Party = (() => {
  'use strict';

  const names = {
    treasure: 'お宝ハント', mine: '地雷原', hop: 'ジャンプブル',
    highlow: 'ハイ＆ロー', rings: 'リング制覇', near: 'ニアピン',
    pins9: 'ナインピン', relay: 'おとなりリレー', mono: '白黒チェンジ', steps9: 'ステップアップ',
  };
  const kinds = Object.keys(names);
  const goals = {normal: 14, hard: 18, expert: 22};
  const rings = [64, 118, 170];
  const bullRadii = [22, 48, 84];
  const reach = 46;

  function draw(random = Math.random, previous = '', fixed = '') {
    if (fixed && !kinds.includes(fixed)) throw new RangeError('Unknown party challenge');
    const pick = list => list[Math.floor(random()*list.length)];
    const pool = kinds.slice();
    return [1, 1, 2].map((multiplier, r) => {
      const kind = fixed || pick(pool.filter(k => r || k !== previous));
      if (!fixed) pool.splice(pool.indexOf(kind), 1);
      const card = {kind, name: names[kind], multiplier};
      const start = Math.floor(random()*20);
      if (kind === 'treasure') card.centres = [start, (start+7)%20, (start+13)%20];
      if (kind === 'mine') card.start = start;
      if (kind === 'hop') {
        const clockwise = pick([1,-1]);
        card.targets = [0, 7, 13].map(i => {
          const angle = (start + i*clockwise) * Math.PI/10;
          const distance = pick([62,74,85]);
          return {x: distance*Math.sin(angle), y: -distance*Math.cos(angle)};
        });
      }
      if (kind === 'highlow') {
        const high = pick([14,16,18]);
        const low = pick([7,9,11]);
        card.limits = pick([[high,-low,high],[-low,high,-low]]);
      }
      if (kind === 'near') card.goal = pick([30,35,40,45,50,55,60]);
      if (kind === 'mono') card.white = pick([true,false]);
      if (kind === 'pins9') {
        // Nine pins in three small triangles. Even the two closest triangles
        // are more than two strike radii apart, so a throw can never score 4.
        card.pins = Array.from({length:9}, (_,i)=>{
          const angle = start*Math.PI/10 + Math.floor(i/3)*2*Math.PI/3;
          const edge = angle + (i%3)*2*Math.PI/3;
          return {x:96*Math.sin(angle)+26*Math.sin(edge), y:-96*Math.cos(angle)-26*Math.cos(edge)};
        });
      }
      return card;
    });
  }

  function state(card, darts) {
    const shot = Math.min(2,darts.length);
    // While the third hit is on screen, keep its target and threshold.
    const setup = darts.slice(0,shot);
    return {
      ...card, shot, target: card.targets?.[shot], limit: card.limits?.[shot],
      raw: darts.reduce((n,d) => n + d.raw, 0),
      bank: darts.reduce((n,d) => n + d.points, 0),
      taken: darts.flatMap(d => d.taken ?? []),
      anchor: setup.findLast(d=>d.anchor != null)?.anchor,
      floor: setup.findLast(d=>d.points>0)?.raw ?? 0,
      ceiling: (shot+1)*20,
      whiteNow: shot===1 ? !card.white : card.white,
    };
  }

  // A wedge is identified by its clockwise position, independent of the number
  // printed on it. All three wedges in a treasure belong to the same prize.
  function treasure(s, index) {
    if (index == null) return;
    const sector = (index+20)%20;
    return s.centres.find(i => (sector - i + 21) % 20 < 3);
  }

  function ring(x, y) {
    const distance = Math.hypot(x, y);
    return rings.findIndex(r => distance <= r);
  }

  function nearPoints(gap) {
    const miss = Math.abs(gap);
    return miss === 0 ? 9 : miss <= 5 ? 6 : miss <= 10 ? 3 : 0;
  }

  function pinsHit(s,x,y) {
    return s.pins.flatMap((pin,i)=>!s.taken.includes(i) &&
      Math.hypot(pin.x-x,pin.y-y)<=reach ? [i] : []);
  }

  // Both the lighting and the scoring ask the same question about a hit.
  // A negative value marks a mine. Zero is an unlit bed.
  function value(s, bed, x, y) {
    if (!bed.points) return 0;
    const index = bed.index == null ? null : (bed.index+20)%20;
    switch (s.kind) {
      case 'treasure': {
        const id = treasure(s, index);
        if (id == null || s.taken.includes(id)) return 0;
        return id === index ? 3 : 2;
      }
      case 'mine':
        return index == null || (index-s.start+20)%5 <= s.shot ? -1 : 3;
      case 'hop': {
        const d = Math.hypot(x-s.target.x, y-s.target.y);
        const band = bullRadii.findIndex(r => d <= r);
        return band < 0 ? 0 : 3-band;
      }
      case 'highlow':
        return (s.limit > 0 ? bed.points >= s.limit : bed.points <= -s.limit) ? 3 : 0;
      case 'rings':
        return s.taken.includes(ring(x,y)) ? 0 : 3;
      case 'pins9':
        return pinsHit(s,x,y).length;
      case 'mono':
        return index != null && bed.mult===1 && (index%2===1)===s.whiteNow ? 3 : 0;
      case 'steps9':
        return bed.points>s.floor && bed.points<=s.ceiling ? 3 : 0;
      case 'relay': {
        if (index == null) return 0;
        if (s.anchor == null) return 3;
        const gap = Math.abs(index-s.anchor);
        const distance = Math.min(gap,20-gap);
        return distance===1 ? 3 : distance===2 ? 2 : 0;
      }
      case 'near':
        return nearPoints(s.goal - s.raw - bed.points);
    }
  }

  function hit(s, bed, x, y) {
    const dart = {x, y, label: bed.label, raw: bed.points, points: 0};
    if (s.kind === 'near') {
      // The first two darts set up the finish. An off-board dart adds zero
      // to the running total, but never cancels the first two throws.
      if (s.shot === 2) dart.points = nearPoints(s.goal - s.raw - dart.raw)*s.multiplier;
      return dart;
    }
    const points = value(s, bed, x, y);
    if (points < 0) {
      dart.mine = true;
      dart.points = s.bank ? -s.bank : 0;
    } else {
      dart.points = points*s.multiplier;
      if (points && s.kind === 'treasure') dart.taken = treasure(s, bed.index);
      if (points && s.kind === 'rings') dart.taken = ring(x,y);
      if (points && s.kind === 'pins9') dart.taken = pinsHit(s,x,y);
      if (points && s.kind === 'relay') dart.anchor = (bed.index+20)%20;
    }
    return dart;
  }

  return {draw, state, hit, value, names, goals, rings, bullRadii, nearPoints, reach};
})();

if (typeof module === 'object') module.exports = Party;
