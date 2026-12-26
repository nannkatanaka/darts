// Short games played on the regular scoring face. Every player shares the
// board, but tracks their own marks, streaks, and points.
const Club = (() => {
  'use strict';

  const targets = [20,19,18,17,16,15,25];
  const halfTargets = ['free',19,'double','triple','bull'];
  const modes = {
    turf: {name:'TURF 9', rounds:3, goals:{normal:5,hard:7,expert:9}},
    cricket: {name:'CRICKET', rounds:8, goals:{normal:10,hard:14,expert:18}},
    half: {name:'HALF IT', rounds:halfTargets.length, goals:{normal:50,hard:100,expert:150}},
    shanghai: {name:'SHANGHAI', rounds:7, goals:{normal:25,hard:42,expert:65}},
    bull: {name:'BULL 9', rounds:3, goals:{normal:6,hard:10,expert:16}},
  };
  for (const mode of Object.values(modes)) mode.start = 0;

  function create(mode, size) {
    if (!Object.hasOwn(modes,mode)) return null;
    switch (mode) {
      case 'cricket': return {marks:Array.from({length:size},()=>targets.map(()=>0))};
      case 'turf': return {owners:Array(20).fill(null)};
      case 'bull': return {streaks:Array(size).fill(0)};
      default: return {};
    }
  }

  function round(game) {
    return Math.floor(game.rounds.length / game.scores.length);
  }

  function halfMatch(target, bed) {
    return target === 'free' || bed.number === target ||
      (target === 'double' && bed.number !== 25 && bed.mult === 2) ||
      (target === 'triple' && bed.mult === 3) || (target === 'bull' && bed.number === 25);
  }

  function marks(game, player) {
    return game.club.marks[player].reduce((sum,n)=>sum+n,0);
  }

  // "open" can still receive marks, "score" earns the owner points, and
  // "dead" is closed by everyone. Use the same states to light the board.
  function status(game, i) {
    if (game.club.marks[game.player][i] < 3) return 'open';
    return game.club.marks.some(row=>row[i]<3) ? 'score' : 'dead';
  }

  function cricket(game, bed, dart) {
    const {player,club,scores} = game;
    const i = targets.indexOf(bed.number);
    if (i < 0 || status(game,i)==='dead') return;
    const row = club.marks[player];
    const added = Math.min(3-row[i], bed.mult);
    row[i] += added;
    dart.marks = added;
    dart.closed = added > 0 && row[i] === 3;
    // Surplus marks can score on the same throw that closes the number.
    dart.points = scores.length === 1 ? added :
      status(game,i)==='score' ? (bed.mult-added)*bed.number : 0;
    if (row.every(n=>n===3) && game.score + dart.points >= Math.max(...scores)) {
      dart.finish = 'cricket';
    }
  }

  function hit(game, bed, x, y) {
    const {club, mode, player, scores, darts} = game;
    const dart = {x,y,label:bed.label,raw:bed.points,points:0};
    const turn = round(game);
    switch (mode) {
      case 'turf': {
        if (bed.index == null) break;
        const index = (bed.index+20)%20;
        dart.stolen = 0;
        dart.captured = [];
        for (const offset of [0,1,-1].slice(0,bed.mult)) {
          const sector = (index+offset+20)%20;
          const previous = club.owners[sector];
          if (previous === player) continue;
          if (previous != null) {
            scores[previous]--;
            dart.stolen++;
          }
          club.owners[sector] = player;
          dart.captured.push(sector);
          dart.points++;
        }
        break;
      }
      case 'bull': {
        if (bed.number !== 25) {
          club.streaks[player]=0;
          break;
        }
        dart.streak = ++club.streaks[player];
        dart.points = bed.mult + (dart.streak > 1 ? 1 : 0);
        break;
      }
      case 'half': {
        if (halfMatch(halfTargets[turn],bed)) dart.points = bed.points;
        if (turn && darts.length===2 && !dart.points && !darts.some(d=>d.points>0)) {
          dart.halved = true;
          dart.points = Math.floor(game.score/2)-game.score;
        }
        break;
      }
      case 'shanghai': {
        if (bed.number !== turn+1) break;
        dart.points = bed.points;
        dart.band = bed.mult;
        if (darts.length===2 && darts.every(d=>d.band) &&
            new Set([...darts.map(d=>d.band),dart.band]).size===3) dart.finish='shanghai';
        break;
      }
      case 'cricket': cricket(game,bed,dart); break;
    }
    scores[player] += dart.points;
    if (dart.finish) {
      club.winner=player;
      game.finished=true;
    }
    return dart;
  }

  function ranking(game) {
    const {scores,club,mode} = game;
    const order = scores.map((points,player)=>({
      player, points, won:club.winner===player,
      marks:mode==='cricket' ? marks(game,player) : 0,
    }));
    const compare=(a,b)=>Number(b.won)-Number(a.won) || b.points-a.points || b.marks-a.marks;
    return order.sort(compare).map(entry=>({...entry,rank:1+order.filter(p=>compare(p,entry)<0).length}));
  }

  function won(game, level) {
    if (game.scores.length === 1) return game.club.winner != null || game.score >= modes[game.mode].goals[level];
    return ranking(game).some(p=>p.rank!==1);
  }

  return {modes, create, hit, halfTargets, halfMatch, targets, marks, status, ranking, won};
})();
if (typeof module === 'object') module.exports = Club;
