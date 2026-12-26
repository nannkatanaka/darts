const {test} = require('node:test');
const assert = require('node:assert/strict');
const Party = require('../party.js');
const Darts = require('../rules.js');
const {newGame, throwDart, nextRound, challenge, roundNumber, roundPoints, turnHistory} = Darts;
const gameWith = (kind, values = {}, size = 1) => {
  const g = newGame('party', 0, size);
  g.cards[0] = {name: Party.names[kind], kind, multiplier:1, ...values};
  return g;
};
const wedge = (i, r = 130) => [Math.sin(i*Math.PI/10)*r, -Math.cos(i*Math.PI/10)*r];
const fire = (g, i, r) => throwDart(g, ...wedge(i,r));
const toss = (g, ...xy) => throwDart(g, ...xy).points;

test('party deals 3 distinct cards, a fresh opener, and a double finale', () => {
  let seed = 5;
  const all = new Set();
  for (let i=0; i<600; i++) {
    const rng = () => (seed = 16807*seed%2147483647) / 2147483647;
    const cards = Party.draw(rng);
    assert.deepEqual(cards.map(c=>c.multiplier), [1,1,2]);
    assert.equal(new Set(cards.map(c=>c.kind)).size,3);
    assert.notEqual(Party.draw(rng,cards[0].kind)[0].kind, cards[0].kind);
    all.add(cards.map(c=>c.kind).join('/'));
    for (const card of cards) {
      if (card.kind === 'hop') {
        assert.equal(card.targets.length,3);
        for (const target of card.targets)
          assert.ok(Math.hypot(target.x,target.y) + Party.bullRadii.at(-1) <= 170);
      }
    }
  }
  assert.ok(all.size>110);
});

test('treasure wraps around 20, consumes the whole prize and recognises negative angles', () => {
  const g = gameWith('treasure', {centres:[0,7,13]});
  assert.equal(fire(g,19).points,2);
  assert.equal(fire(g,0).points,0);
  assert.equal(fire(g,13,102).points,3);
  assert.equal(roundPoints(g),5);
  for (let c=0;c<20;c++) {
    const s = gameWith('treasure',{centres:[c]});
    assert.equal(toss(s,0,0),0);
    assert.equal(fire(s,c).points,3);
    assert.equal(fire(s,(c+1)%20).points,0);
  }
});

test('two safe hits followed by a mine only take back points from this turn', () => {
  const g = gameWith('mine',{start:18, multiplier:2});
  g.scores[0]=11;
  assert.equal(fire(g,0).points,6);
  assert.equal(fire(g,0).points,6);
  const bomb = fire(g,0);
  assert.equal(bomb.mine,true);
  assert.equal(bomb.points,-12);
  assert.equal(roundPoints(g),0);
  assert.equal(g.score,11);
  const h = gameWith('mine',{start:0});
  assert.equal(throwDart(h,0,0).mine,true);
  assert.equal(toss(h,0,178),0);
  assert.equal(fire(h,4).points,3);
});

test('each jump bull moves once per accepted throw and its bands match their edges', () => {
  const targets = [{x:0,y:-85},{x:80,y:0},{x:0,y:73}];
  const g = gameWith('hop',{targets});
  assert.equal(challenge(g).target,targets[0]);
  assert.equal(toss(g,22,-85),3);
  assert.equal(challenge(g).target,targets[1]);
  assert.equal(toss(g,80,48),2);
  assert.equal(toss(g,84,73),1);
  assert.equal(throwDart(g,0,73),undefined);
  assert.equal(g.score,6);
});

test('high and low use the multiplied bed value, including bulls and excluding misses', () => {
  const g = gameWith('highlow',{limits:[16,-9,16]});
  assert.equal(fire(g,5,102).points,3); // T6 is worth 18.
  assert.equal(fire(g,5,165).points,0);
  assert.equal(toss(g,0,11),3);
  const h = gameWith('highlow',{limits:[-9,16,-9]});
  assert.equal(toss(h,0,198),0);
  assert.equal(fire(h,13).points,3);
  assert.equal(fire(h,17).points,3);
});

test('rings allow each radius band once, in any order, including on the wire', () => {
  const g = gameWith('rings');
  assert.equal(toss(g,0,118),3);
  assert.equal(toss(g,0,64),3);
  assert.equal(toss(g,0,170),3);
  assert.deepEqual(challenge(g).taken,[1,0,2]);
  const h=gameWith('rings');
  assert.equal(toss(h,0,0),3);
  assert.equal(toss(h,0,44),0);
  assert.equal(toss(h,0,170.1),0);
});

test('near awards once, handles both sides, and zero throws keep a target already reached', () => {
  for (const [delta,expected] of [[0,9],[1,6],[5,6],[6,3],[10,3],[11,0]]) {
    for (const sign of [-1,1]) {
      const g = gameWith('near',{goal:50+sign*delta,multiplier:2});
      assert.equal(toss(g,0,0),0);
      assert.equal(toss(g,0,175),0);
      assert.equal(toss(g,0,180),expected*2);
      assert.equal(challenge(g).raw,50);
      assert.equal(g.score,expected*2);
      assert.equal(Darts.award(g),'');
    }
  }
});

test('all party sizes and opening orders share a deal, reset per-player targets and end on ties', () => {
  for (let size=1;size<=4;size++) for (let start=0;start<size;start++) {
    const g = newGame('party',start,size);
    g.cards = [
      {kind:'treasure',centres:[0,7,13],multiplier:1},
      {kind:'rings',multiplier:1},
      {kind:'hop',targets:[{x:0,y:-60},{x:60,y:0},{x:0,y:60}],multiplier:2},
    ];
    const cards = JSON.stringify(g.cards);
    for (let t=0; t<size*3;t++) {
      nextRound(g);
      assert.equal(g.player,(start+t)%size);
      assert.equal(g.finished,false);
      assert.deepEqual(challenge(g).taken,[]);
      const n=roundNumber(g);
      const points = n===1 ? [0,7,13].map(i=>fire(g,i).points) :
        n===2 ? [0,90,150].map(y=>toss(g,0,y)) :
        g.cards[2].targets.map(({x,y})=>toss(g,x,y));
      const max=n===3 ? 6 : 3;
      assert.deepEqual(points,[max,max,max]);
      assert.equal(roundPoints(g),3*max);
      assert.equal(Darts.isTiebreak(g),false);
    }
    assert.equal(g.finished,true);
    assert.equal(cards,JSON.stringify(g.cards));
    assert.deepEqual(g.scores,Array(size).fill(36));
    assert.equal(turnHistory(g).length,3*size);
    for(let i=0;i<size;i++) assert.equal(Darts.stats(g,i).count,9);
  }
  for(const size of [-2,0,5,2.5])assert.throws(()=>newGame('party',0,size),RangeError);
});

test('All ten challenges can be chosen directly, with the same final multiplier',()=>{
  assert.equal(Object.keys(Party.names).length,10);
  for(const name of Object.keys(Party.names)) {
    const game=newGame('party',1,2,'',name);
    assert.equal(game.fixed,name);
    assert.deepEqual(game.cards.map(c=>c.kind),[name,name,name]);
    assert.deepEqual(game.cards.map(c=>c.multiplier),[1,1,2]);
    assert.notEqual(game.cards[0],game.cards[1]);
  }
  assert.throws(()=>Party.draw(Math.random,'','unknown'),RangeError);
});

test('Nine pins scores each skittle once and all rotations allow exactly nine',()=>{
  for(let i=0;i<20;i++) {
    const card=Party.draw(()=>i/20,'','pins9')[2];
    const g=gameWith('pins9',card);
    for(let j=0;j<9;j+=3) {
      const triangle=card.pins.slice(j,j+3);
      const xy=['x','y'].map(k=>triangle.reduce((n,p)=>n+p[k]/3,0));
      assert.equal(toss(g,...xy),6);
      assert.equal(Party.value(challenge(g),Darts.bedAt(...xy),...xy),0);
    }
    assert.equal(g.score,18);
    assert.equal(challenge(g).taken.length,9);
  }
});

test('Relay moves on success, wraps, excludes bull and keeps the last successful anchor',()=>{
  const g=gameWith('relay');
  assert.equal(fire(g,19).points,3);
  assert.equal(fire(g,4).points,0);
  assert.equal(challenge(g).anchor,19);
  assert.equal(fire(g,0).points,3);
  const other=gameWith('relay');
  assert.equal(toss(other,0,0),0);
  assert.equal(fire(other,1,165).points,3);
  assert.equal(fire(other,19,102).points,2);
});

test('Mono alternates the original white and black singles, never a wire or bull',()=>{
  const g=gameWith('mono',{white:true});
  assert.equal(fire(g,1).points,3);
  assert.equal(fire(g,18).points,3);
  assert.equal(fire(g,19,102).points,0);
  const h=gameWith('mono',{white:false});
  assert.equal(fire(h,0,165).points,0);
  assert.equal(toss(h,0,0),0);
  assert.equal(fire(h,1).points,0);
});

test('Steps raises its floor only with a successful throw and respects all ceilings',()=>{
  const g=gameWith('steps9');
  assert.equal(fire(g,0).points,3);
  assert.equal(fire(g,0,2).points,0);
  assert.equal(challenge(g).floor,20);
  assert.equal(fire(g,0,102).points,3);
  const h=gameWith('steps9');
  assert.equal(toss(h,0,12),0);
  assert.equal(toss(h,0,12),3);
  assert.equal(toss(h,0,0),3);
  const k=gameWith('steps9');
  assert.deepEqual([130,165,102].map(r=>fire(k,0,r).points),[3,3,3]);
  assert.equal(challenge(k).floor,40);
  assert.equal(challenge(k).ceiling,60);
});
