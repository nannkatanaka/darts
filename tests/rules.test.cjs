const {test} = require('node:test');
const assert = require('node:assert/strict');
const {scoreAt, newGame, throwDart, nextRound, roundPoints, roundOver, stats} = require('../rules.js');

test('all 20 wedges have the right value in the single, double and triple bands', () => {
  const values = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  values.forEach((value, i) => {
    for (const angle of [i*18 - 8.9, i*18, i*18 + 8.9]) {
      const rad = angle * Math.PI / 180;
      for (const [r, multiplier] of [[45,1], [102,3], [133,1], [165,2], [180,0]]) {
        assert.equal(scoreAt(r * Math.sin(rad), -r * Math.cos(rad)).points, value * multiplier);
      }
    }
  });
});

test('rings and bulls agree at both sides of the wires', () => {
  const cases = [
    [0,50], [7,50], [7.01,25], [16,25], [16.01,20], [96.99,20], [97,60],
    [107,60], [107.01,20], [159.99,20], [160,40], [170,40], [170.01,0], [214,0],
  ];
  for (const [radius, score] of cases) assert.equal(scoreAt(0,-radius).points, score);
});

test('a last-dart hint can only offer scores that exist on the board', () => {
  const {minimumHit} = require('../rules.js');
  const legal = new Set([0,25,50]);
  for (let n=1; n<=20; n++) for (let multiplier=1; multiplier<=3; multiplier++) legal.add(n*multiplier);
  for (let need=0; need<=60; need++) {
    const hit = minimumHit(need);
    assert.ok(legal.has(hit) && hit >= need);
    for (let less=need; less<hit; less++) assert.ok(!legal.has(less));
  }
  assert.equal(minimumHit(49),50);
  assert.equal(minimumHit(58),60);
  assert.equal(minimumHit(61),undefined);
});

test('count up ends after 24 throws and rejects extra darts or a skipped turn', () => {
  const game = newGame();
  for (let r=0; r<8; r++) {
    nextRound(game);
    assert.equal(game.rounds.length, r);
    for (let i=0; i<3; i++) {
      assert.equal(game.finished, false);
      throwDart(game, 0,-102);
    }
    assert.equal(roundOver(game), true);
    assert.equal(roundPoints(game), 180);
    assert.equal(throwDart(game, 0, 0), undefined);
  }
  assert.equal(game.score, 1440);
  assert.equal(game.finished, true);
  nextRound(game);
  assert.deepEqual(stats(game), {count:24, average:'60.0', highest:180, bulls:0});
});

test('both 01 games accept a final single and stop mid-round', () => {
  for (const mode of ['301', '501']) {
    const game = newGame(mode);
    while (game.score > 1) {
      nextRound(game);
      throwDart(game, 0, 0);
    }
    nextRound(game);
    const n = stats(game).count;
    throwDart(game, 40, -125);
    assert.equal(game.finished, true);
    assert.equal(game.score, 0);
    throwDart(game, 0, 0);
    assert.equal(stats(game).count, n + 1);
    assert.equal(stats(game).bulls, n);
  }
});

test('a bust undoes the whole turn, counts the darts and then allows a finish', () => {
  const game = newGame('301');
  // 301 - (60+60+60) - (50+50+0) = 21.
  for (let i=0; i<3; i++) throwDart(game, 0, -102);
  nextRound(game);
  throwDart(game, 0, 0);
  throwDart(game, 0, 0);
  throwDart(game, 0, 180);
  nextRound(game);
  throwDart(game, 0, -73);
  assert.equal(game.score, 1);
  throwDart(game, 0, 33);
  assert.equal(game.bust, true);
  assert.equal(game.score, 21);
  assert.equal(roundPoints(game), 0);
  assert.equal(stats(game).count, 8);
  nextRound(game);
  assert.equal(game.bust, false);
  throwDart(game, 0, -73);
  throwDart(game, 40, -125);
  assert.equal(game.finished, true);
  assert.equal(game.score, 0);
});

test('01 stops on the last round, including when the last dart busts', () => {
  for (const [mode, rounds] of [['301',10], ['501',15]]) {
    const game = newGame(mode);
    for (let r=1; r<=rounds; r++) {
      nextRound(game);
      assert.equal(game.finished, false);
      for (let i=0; i<3; i++) throwDart(game, 0, mode==='301' ? 0 : 200);
    }
    assert.equal(game.finished, true);
    assert.equal(game.score, mode==='301' ? 1 : 501);
    assert.equal(game.bust, mode==='301');
  }
});

test('QUICK 9 gives exactly three turns, counts the ordinary score, and ends on the ninth dart', () => {
  const game = newGame('quick');
  for (let i=0; i<9; i++) {
    nextRound(game);
    assert.equal(game.finished, false);
    throwDart(game, 0, -102);
  }
  assert.equal(game.finished, true);
  assert.equal(game.score, 540);
  assert.equal(stats(game).count, 9);
  assert.equal(throwDart(game, 0, -102), undefined);
});

test('local two-player games give each player nine darts even when the leader starts', () => {
  const {roundNumber, turnHistory} = require('../rules.js');
  for (const opener of [0,1]) {
    const game = newGame('duel',opener);
    for (let turn=0; turn<6; turn++) {
      nextRound(game);
      assert.equal(game.player, (opener + turn) % 2);
      assert.equal(roundNumber(game), 1 + Math.floor(turn/2));
      for (let i=0; i<3; i++) {
        assert.equal(game.finished,false);
        throwDart(game,0,game.player === opener ? 0 : -74);
      }
      assert.equal(roundOver(game),true);
    }
    assert.equal(game.finished,true);
    assert.equal(game.scores[opener],450);
    assert.equal(game.scores[1-opener],180);
    assert.equal(stats(game,opener).bulls,9);
    assert.equal(stats(game,1-opener).average,'20.0');
    assert.equal(turnHistory(game).length,6);
  }
});

test('a tie extends in pairs of single darts until both players have had a shot', () => {
  const {isTiebreak, roundNumber} = require('../rules.js');
  const game = newGame('duel');
  for(let i=0; i<18; i++){
    nextRound(game);
    throwDart(game,0,60);
  }
  assert.equal(game.finished,false);
  for(let i=0; i<4; i++){
    nextRound(game);
    assert.equal(isTiebreak(game),true);
    assert.equal(roundNumber(game),4+Math.floor(i/2));
    throwDart(game,0,i===3 ? -102 : 0);
    assert.equal(roundOver(game),true);
    assert.equal(throwDart(game,0,0),undefined);
    assert.equal(game.finished,i===3);
  }
  assert.deepEqual(game.scores,[127,137]);
});

test('awards follow the three darts without modifying the score', () => {
  const {award} = require('../rules.js');
  for (const [positions,title] of [
    [[-102,-102,-102],'TON 80'], [[0,0,0],'THREE IN THE BLACK'],
    [[0,11,0],'HAT TRICK'], [[-102,0,0],'HIGH TON'], [[-102,0,20],'LOW TON']
  ]) {
    const game = newGame('quick');
    for (const y of positions) throwDart(game,0,y);
    assert.equal(award(game),title);
    assert.equal(game.score,roundPoints(game));
  }
});
