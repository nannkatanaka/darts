const {test} = require('node:test');
const assert = require('node:assert/strict');
const Club = require('../club.js');
const Darts = require('../rules.js');
const {newGame, throwDart, roundOver, nextRound, roundPoints, turnHistory} = Darts;

function wedge(g,n,m=1) {
  if (n===25) return throwDart(g,0,m===2 ? 0 : 12);
  if (!n) return throwDart(g,185,0);
  const a = Math.PI*Darts.board.numbers.indexOf(n)/10;
  const r = [0,130,165,102][m];
  return throwDart(g,Math.sin(a)*r,-Math.cos(a)*r);
}
const next = (g, ...hits)=>{
  for(const h of hits) wedge(g,...(Array.isArray(h)?h:[h]));
  assert.equal(roundOver(g),true);
  nextRound(g);
};

test('Turf surrounds 20 on a triple, wraps clockwise from 5 and transfers ownership',()=>{
  const g=newGame('turf',0,3);
  const d=wedge(g,20,3);
  assert.deepEqual(d.captured,[0,1,19]);
  assert.equal(wedge(g,20).points,0);
  assert.equal(wedge(g,25).points,0);
  nextRound(g);
  assert.equal(wedge(g,5,2).stolen,2);
  assert.deepEqual(g.scores,[1,2,0]);
  next(g,20,1);
  assert.equal(wedge(g,20,3).stolen,3);
  assert.deepEqual(g.scores,[0,0,3]);
  assert.equal(Club.ranking(g)[0].player,2);
  assert.equal(wedge(g,0).points,0);
  assert.equal(wedge(g,5,2).stolen,0);
  assert.equal(Darts.award(g),'');
});

test('Bull streaks survive turns, stay separate for each player and break on non-bulls',()=>{
  const g=newGame('bull',0,2);
  next(g,25,[25,2],25);
  assert.equal(g.scores[0],6);
  next(g,[25,2],0,20);
  assert.equal(g.scores[1],2);
  assert.equal(wedge(g,25).streak,4);
  assert.equal(wedge(g,20).points,0);
  assert.equal(wedge(g,25,2).points,2);
  const h=newGame('bull');
  for(let i=0;i<3;i++)next(h,[25,2],[25,2],[25,2]);
  assert.equal(h.score,26);
  assert.ok(Club.won(h,'expert'));
});

test('Half It halves an odd score once only on a completely blank challenge',()=>{
  const g=newGame('half');
  next(g,19,20,20);
  assert.equal(g.score,59);
  wedge(g,20);wedge(g,18);
  assert.equal(g.score,59);
  const d=wedge(g,25);
  assert.equal(d.halved,true);
  assert.equal(d.points,-30);
  assert.equal(g.score,29);
  assert.equal(roundPoints(g),-30);
  nextRound(g);
  next(g,[25,2],[20,3],[16,2]); // double ring only
  assert.equal(g.score,61);
  next(g,[20,3],0,[19,2]);
  assert.equal(g.score,121);
  next(g,25,[25,2],20);
  assert.equal(g.score,196);
  assert.equal(turnHistory(g).reduce((n,t)=>n+t.points,0),g.score);
  assert.equal(g.finished,true);
  const h=newGame('half');
  next(h,0,0,0);next(h,[19,2],[19,3],19);
  assert.equal(h.score,114);
});

test('Shanghai counts only this round’s number and rewards all three beds in any order',()=>{
  for(const order of [[1,2,3],[2,1,3],[3,1,2],[3,2,1],[2,3,1],[1,3,2]]) {
    const g=newGame('shanghai',0,2);
    next(g,[1,3],[1,3],[1,3]); // previous leader
    for(const m of order)wedge(g,1,m);
    assert.ok(g.finished);
    assert.ok(g.scores[0]>g.scores[1]);
    assert.equal(Club.ranking(g)[0].player,1);
    assert.equal(g.darts[2].finish,'shanghai');
  }
  const g=newGame('shanghai');
  next(g,1,[1,2],[2,3]);
  assert.equal(g.score,3);
  next(g,25,0,[2,3]);
  assert.equal(g.score,9);
  next(g,[3,3],3,[3,2]);
  assert.equal(g.finished,true);
  assert.ok(Club.won(g,'expert'));
});

test('Cricket solo caps three marks per field and can finish with a single dart left',()=>{
  const g=newGame('cricket');
  assert.equal(wedge(g,14,3).points,0);
  assert.equal(wedge(g,20,2).points,2);
  assert.equal(wedge(g,20,3).points,1);
  assert.equal(Club.status(g,0),'dead');
  nextRound(g);
  next(g,20,[19,3],[18,3]);
  next(g,[17,3],[16,3],[15,3]);
  assert.equal(wedge(g,25,2).points,2);
  assert.equal(wedge(g,25,2).points,1);
  assert.ok(g.finished);
  assert.equal(g.score,21);
  assert.equal(Club.marks(g,0),21);
  assert.equal(wedge(g,20),undefined);
});

test('Cricket scores excess marks only until the last opponent closes, including bull',()=>{
  const g=newGame('cricket',0,3);
  next(g,[20,2],[20,3],[25,2]);
  assert.deepEqual(g.scores,[40,0,0]);
  next(g,[20,3],20,25);
  assert.deepEqual(g.scores,[40,20,0]);
  next(g,[20,3],[20,3],[25,2]);
  assert.equal(Club.status(g,0),'dead');
  next(g,[25,2],25,20);
  assert.deepEqual(g.scores,[90,20,0]);
  next(g,[25,2],25,20);
  next(g,[25,2],25,20);
  assert.deepEqual(g.scores,[90,45,0]);
  assert.equal(Club.status(g,6),'dead');
});

test('Cricket all closed needs a leading score, and still allows scoring to catch up',()=>{
  const g=newGame('cricket',0,2);
  next(g,[20,3],[20,3],0);
  next(g,[20,3],[19,3],[18,3]);
  next(g,0,0,0);
  next(g,[17,3],[16,3],[15,3]);
  next(g,0,0,0);
  wedge(g,25,2);wedge(g,25);
  assert.equal(g.finished,false);
  assert.equal(wedge(g,19,3).points,57);
  assert.equal(g.finished,false);
  nextRound(g);next(g,0,0,0);
  assert.equal(wedge(g,15).finish,'cricket');
  assert.equal(g.finished,true);
  assert.equal(g.club.winner,1);
  assert.deepEqual(g.scores,[60,72]);
});

test('Cricket at the limit breaks equal scores by marks and honours exact ties',()=>{
  const g=newGame('cricket',0,3);
  next(g,19,0,0);
  next(g,[16,3],0,0);
  next(g,[15,3],0,0);
  while(!g.finished)next(g,0,0,0);
  assert.deepEqual(Club.ranking(g).map(p=>[p.player,p.rank]),[[1,1],[2,1],[0,3]]);
});

test('All new modes honour the turn limit, identical chances, all seat orders and restarts',()=>{
  for(const [mode,{rounds}] of Object.entries(Club.modes)) {
    for(let size=1;size<=4;size++)for(let first=0;first<size;first++) {
      const g=newGame(mode,first,size);
      const initial=JSON.stringify(g.club);
      for(let i=0;i<size*rounds;i++){
        assert.equal(g.player,(first+i)%size);
        assert.equal(g.finished,false);
        assert.equal(Darts.roundNumber(g),Math.floor(i/size)+1);
        for(let k=0;k<3;k++)wedge(g,0);
        assert.equal(wedge(g,20),undefined);
        nextRound(g);
      }
      assert.ok(g.finished);
      assert.equal(Club.won(g,'normal'),false);
      assert.equal(turnHistory(g).length,size*rounds);
      assert.equal(JSON.stringify(newGame(mode,first,size).club),initial);
    }
  }
});
