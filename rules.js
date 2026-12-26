// The renderer, sight and scoring all use the same coordinates, centred at (0, 0).
const Darts = (() => {
  'use strict';

  const party = typeof module === 'object' ? require('./party.js') : Party;
  const club = typeof module === 'object' ? require('./club.js') : Club;
  const board = {
    edge: 214,
    double: [160, 170],
    triple: [97, 107],
    bull: [7, 16],
    numbers: [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5],
  };

  const modes = {
    ...club.modes,
    quick: { name: 'QUICK 9', start: 0, rounds: 3, goals: { normal: 250, hard: 300, expert: 360 } },
    party: { name: 'PARTY 9', start: 0, rounds: 3, goals: party.goals },
    duel: { name: 'VS 9', start: 0, rounds: 3 },
    count: { name: 'COUNT UP', start: 0, rounds: 8 },
    301: { name: '301', start: 301, rounds: 10 },
    501: { name: '501', start: 501, rounds: 15 },
  };

  // Use the very same bed for the score and the short highlight on impact.
  function bedAt(x, y) {
    const r = Math.hypot(x, y);
    if (r > board.double[1]) return { label: 'MISS', points: 0 };
    if (r <= board.bull[0]) return { label: 'D-BULL', points: 50, number: 25, mult: 2, radii: [0, board.bull[0]] };
    if (r <= board.bull[1]) return { label: 'BULL', points: 25, number: 25, mult: 1, radii: board.bull };

    // Zero is twelve o'clock. Each 18° sector straddles its number.
    const index = Math.round(Math.atan2(x, -y) * 10 / Math.PI);
    const n = board.numbers[(index + 20) % 20];
    if (r >= board.double[0]) return { label: 'DOUBLE ' + n, points: 2 * n, number: n, mult: 2, index, radii: board.double };
    if (r >= board.triple[0] && r <= board.triple[1]) return { label: 'TRIPLE ' + n, points: 3 * n, number: n, mult: 3, index, radii: board.triple };
    const radii = r < board.triple[0] ? [board.bull[1], board.triple[0]] : [board.triple[1], board.double[0]];
    return { label: 'SINGLE ' + n, points: n, number: n, mult: 1, index, radii };
  }

  function scoreAt(x, y) {
    const {label, points} = bedAt(x,y);
    return {label, points};
  }

  // On the final dart a gap of 58, for example, can be beaten but cannot be tied.
  const singleDartScores = [...new Set([0, 25, 50, ...board.numbers.flatMap(n => [n, 2*n, 3*n])])].sort((a,b) => a-b);
  function minimumHit(points) {
    return singleDartScores.find(score => score >= points);
  }

  function newGame(mode = 'count', opener = 0, players = 1, previous = '', fixed = '') {
    const size = mode === 'party' || Object.hasOwn(club.modes,mode) ? players : mode === 'duel' ? 2 : 1;
    if (!Number.isInteger(size) || size < 1 || size > 4) throw new RangeError('Choose 1–4 players');
    const scores = Array(size).fill(modes[mode].start);
    return {
      mode, scores, player: opener % size,
      club: club.create(mode,size),
      cards: mode === 'party' ? party.draw(Math.random, previous, fixed) : null,
      fixed: mode === 'party' ? fixed : '',
      rounds: [], darts: [], bust: false, finished: false,
      get score() { return this.scores[this.player]; },
    };
  }

  // A round comprises one turn per player. Only completed turns go into rounds.
  function roundNumber(game) {
    return 1 + Math.floor(game.rounds.length / game.scores.length);
  }

  function isTiebreak(game) {
    return game.mode === 'duel' && roundNumber(game) > modes.duel.rounds;
  }

  function challenge(game) {
    return game.cards ? party.state(game.cards[roundNumber(game)-1], game.darts) : null;
  }

  function roundPoints(game) {
    return game.bust ? 0 : game.darts.reduce((sum, dart) => sum + dart.points, 0);
  }

  function roundOver(game) {
    return game.bust || game.darts.length >= (isTiebreak(game) ? 1 : 3) || game.finished;
  }

  function throwDart(game, x, y) {
    if (roundOver(game)) return;
    const { mode, player, scores } = game;
    const bed = bedAt(x,y);
    const dart = game.club ? club.hit(game, bed, x, y) :
      game.cards ? party.hit(challenge(game),bed,x,y) : {x,y,label:bed.label,points:bed.points};
    game.darts.push(dart);
    if (!game.club && modes[mode].start === 0) scores[player] += dart.points;
    if (modes[mode].start !== 0) {
      scores[player] -= dart.points;
      if (game.score < 0) {
        // A bust cancels every dart in this turn.
        scores[player] += roundPoints(game);
        game.bust = true;
      } else if (game.score === 0) {
        game.finished = true;
      }
    }
    if (!game.finished && roundOver(game) && roundNumber(game) >= modes[mode].rounds) {
      // In a tie, both players get another dart, even if the first player scores.
      const evenTurns = (game.rounds.length + 1) % scores.length === 0;
      game.finished = evenTurns && (mode !== 'duel' || scores[0] !== scores[1]);
    }
    return dart;
  }

  function turnHistory(game) {
    return [...game.rounds, {
      player: game.player, darts: game.darts, points: roundPoints(game), bust: game.bust,
    }];
  }

  function nextRound(game) {
    if (game.finished || !roundOver(game)) return;
    game.rounds = turnHistory(game);
    game.player = (game.player + 1) % game.scores.length;
    game.darts = [];
    game.bust = false;
  }

  function stats(game, player = game.player) {
    const turns = turnHistory(game).filter(turn => turn.player === player);
    const darts = turns.flatMap(turn => turn.darts);
    const total = Math.abs(modes[game.mode].start - game.scores[player]);
    return {
      count: darts.length,
      bulls: darts.filter(d => d.label.endsWith('BULL')).length,
      average: darts.length ? (total / darts.length).toFixed(1) : '0.0',
      highest: Math.max(0, ...turns.map(turn => turn.points)),
    };
  }

  function award(game) {
    if (game.cards || game.club || game.darts.length !== 3 || game.bust) return '';
    const points = roundPoints(game);
    if (points === 180) return 'TON 80';
    if (game.darts.every(d => d.label === 'D-BULL')) return 'THREE IN THE BLACK';
    if (game.darts.every(d => d.label.endsWith('BULL'))) return 'HAT TRICK';
    if (points >= 151) return 'HIGH TON';
    if (points >= 100) return 'LOW TON';
    return '';
  }

  return { board, modes, bedAt, scoreAt, minimumHit, newGame, roundNumber, isTiebreak, challenge, roundOver, roundPoints,
    throwDart, turnHistory, nextRound, stats, award };
})();

if (typeof module === 'object') module.exports = Darts;
