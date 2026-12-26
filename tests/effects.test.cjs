const {test} = require('node:test');
const assert = require('node:assert/strict');
const Darts = require('../rules.js');
const {cue} = require('../effects.js');

function throwAndRead(game, x, y) {
  const dart = Darts.throwDart(game, x, y);
  const countdown = Darts.modes[game.mode].start > 0;
  return cue({
    dart, countdown, card: Darts.challenge(game), count: game.darts.length,
    award: Darts.award(game), total: Darts.roundPoints(game), bust: game.bust,
    checkout: countdown && game.score === 0,
  });
}

test('basic hits, wire hits and bullseyes have distinct levels of feedback', () => {
  for (const [y, tier, amount, cheer] of [
    [190,0,'MISS',false], [-130,0,'+20',false], [-165,1,'+40',false],
    [11,2,'+25',false], [0,3,'+50',true], [-102,3,'+60',true],
  ]) {
    const mark = throwAndRead(Darts.newGame('quick'),0,y);
    assert.deepEqual([mark.tier,mark.amount,mark.cheer],[tier,amount,cheer]);
  }
});

test('a three-dart award takes priority over an individual hit', () => {
  for (const [y, title] of [[-102,'180'],[0,'THREE IN THE BLACK'],[10,'HAT TRICK']]) {
    const game = Darts.newGame('quick');
    throwAndRead(game,0,y);
    throwAndRead(game,0,y);
    const mark = throwAndRead(game,0,y);
    assert.equal(mark.title,title);
    assert.equal(mark.cheer,true);
  }
});

test('01 subtracts points, announces a bust, and celebrates an exact finish', () => {
  const game = Darts.newGame('301');
  game.scores[0]=40;
  assert.equal(throwAndRead(game,0,-130).amount,'−20');
  assert.equal(throwAndRead(game,0,-102).title,'BUST');
  assert.equal(game.score,40);
  Darts.nextRound(game);
  assert.equal(throwAndRead(game,0,-165).title,'GAME SHOT');
});

test('high and low celebrate the completed throw while the face shows the next target', () => {
  const game = Darts.newGame('party');
  game.cards[0]={kind:'highlow',limits:[16,-9,16],multiplier:1};
  assert.equal(throwAndRead(game,0,-130).title,'HIGH');
  assert.equal(Darts.challenge(game).limit,-9);
  assert.equal(throwAndRead(game,0,130).title,'LOW');
  assert.equal(throwAndRead(game,0,-130).title,'PERFECT');
});

test('party labels distinguish a mine from a bull and tally a near finish only once', () => {
  const game = Darts.newGame('party');
  game.cards[0]={kind:'mine',start:1,multiplier:1};
  throwAndRead(game,0,-130);
  const mine = throwAndRead(game,0,0);
  assert.deepEqual([mine.title,mine.amount,mine.cheer],['BOOM!','−3',false]);
  const next = Darts.newGame('party');
  next.cards[0]={kind:'near',goal:60,multiplier:2};
  assert.equal(throwAndRead(next,0,-130).amount,'20 / 60');
  assert.equal(throwAndRead(next,0,-130).amount,'40 / 60');
  assert.equal(throwAndRead(next,0,-130).amount,'+18 PTS');
});
