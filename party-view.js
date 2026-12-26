const PartyView = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const brief = {
    treasure:'金色の扇を集めよう。宝石の列が最高点。',
    mine:'広がる地雷を避けて3投を投げ切ろう。',
    hop:'投げるたびに移る小さな的を狙おう。',
    highlow:'高い点と低い点を交互に狙おう。',
    rings:'内・中・外の輪に1本ずつ当てよう。',
    near:'3投の合計を指定の点数に近づけよう。',
    pins9:'3本の真ん中を狙って一気に倒そう。',
    relay:'前に当てた数字の隣へつなごう。',
    mono:'白と黒のシングルを交互に狙おう。',
    steps9:'上限を守りつつ前の得点を超えよう。',
  };
  const use = kind => `<svg aria-hidden="true"><use href="#${kind}"/></svg>`;
  const at = (r, i) => {
    const a = Math.PI*i/10;
    return [r*Math.sin(a), -r*Math.cos(a)];
  };

  // Paths use the scoring face's own coordinate system. The same arc helper
  // also draws the brief highlight on a standard dart.
  function arc(inner, outer, index, span = 1) {
    if (index == null) {
      const circle = r => `M0 ${-r}a${r} ${r} 0 1 1 0 ${2*r}a${r} ${r} 0 1 1 0 ${-2*r}Z`;
      return circle(outer) + (inner ? circle(inner) : '');
    }
    const a = index-.5, b = a+span;
    return `M${at(inner,a)}L${at(outer,a)}A${outer} ${outer} 0 0 1 ${at(outer,b)}L${at(inner,b)}A${inner} ${inner} 0 0 0 ${at(inner,a)}Z`;
  }

  function info(s) {
    const m = s.multiplier;
    switch (s.kind) {
      case 'treasure':
        return {
          rule: `金色に当てると${2*m}点、宝石の列は${3*m}点`,
          tip: `取ったお宝は消える　残り${3-s.taken.length}個`,
          help: '金色の扇形を1つずつ狙います。宝石がある中央の数字は3点、両隣は2点。取った扇形ではもう得点できません。',
        };
      case 'mine':
        return {
          rule: `安全地帯は${3*m}点　地雷でこの回の点を失う`,
          tip: s.shot < 2 ? '1投ごとに地雷が広がる' : s.bank ? `赤い地雷に注意！　現在${s.bank}点` : '赤いしま模様とブルを避けよう',
          help: '赤以外の数字に当てると3点。赤い部分とブルは地雷です。当たるとこのラウンドでそこまでに得た点が消えます。次の1投からまた得点できます。盤外は0点です。',
        };
      case 'hop':
        return {
          rule: `移動する的の中心へ　外から${m}・${2*m}・${3*m}点`,
          tip: '的は1投ごとに移動',
          help: '小さな的が1投ごとに別の場所へ移ります。外側の輪から1点、2点、中心は3点。元の盤面の数字は関係ありません。',
        };
      case 'highlow': {
        const high = s.limit > 0;
        return {
          rule: `${Math.abs(s.limit)}点${high ? '以上' : '以下'}のエリアで${3*m}点`,
          tip: (high ? '高い点を狙おう' : '小さい点を狙おう') + '　盤外は無効',
          help: '高い点と低い点を交互に狙います。その投の条件を満たせば3点。ダブルやトリプルは通常の倍率で計算し、ブルは25点か50点、盤外は無効です。',
        };
      }
      case 'rings':
        return {
          rule: `内・中・外の輪に1本ずつ　各${3*m}点`,
          tip: `まだ光っている輪を狙おう　残り${3-s.taken.length}つ`,
          help: '内・中・外の3つの輪に1本ずつ当てます。どの順番でも1つにつき3点。同じ輪に2本目が刺さっても加点されません。',
        };
      case 'pins9':
        return {
          rule: `ピンを倒そう　1本${m}点・残り${9-s.taken.length}本`,
          tip: '3本の真ん中を狙うと一気に倒せる',
          help: '着弾の周りにあるピンをまとめて倒します。1本1点、1投で最大3点。倒れたピンは消えます。3本の中心が狙い目です。',
        };
      case 'mono':
        return {
          rule: `${s.whiteNow?'白':'黒'}のシングルに当てると${3*m}点`,
          tip: '白と黒が1投ごとに交代　細いリングは無効',
          help: '指定された色のシングルに当てると3点。数字の大きさは関係ありません。投げるたびに色が入れ替わり、ダブル・トリプル・ブルは0点です。',
        };
      case 'steps9':
        return {
          rule: `${s.floor+1}〜${s.ceiling}点のエリアで${3*m}点`,
          tip: '前に成功した点を超えよう　上限は20・40・60点',
          help: '最初は1〜20点。次からは直前に成功した点より高い得点を狙います。上限は順に20・40・60点。成功ごとに3点で、失敗しても下限は変わりません。',
        };
      case 'relay':
        return {
          rule: s.anchor==null ? `好きな数字からスタート　${3*m}点` :
            `${Darts.board.numbers[s.anchor]}の隣で${3*m}点、2つ隣で${2*m}点`,
          tip: s.anchor==null ? 'ブル以外の数字を選ぼう' : '金色が真隣　当てた数字からまた隣へ',
          help: 'ブル以外の数字に当てて3点。以降は最後に成功した数字の左右どちらかの隣で3点、2つ隣で2点です。外しても起点は変わりません。',
        };
      case 'near': {
        const gap = s.goal-s.raw;
        const need = gap > 0 ? `あと${gap}点` : gap ? `${-gap}点オーバー` : 'ぴったり！';
        return {
          rule: `3投で${s.goal}点を狙え　${s.raw}点 ／ ${need}`,
          tip: `ぴったり${9*m}点　±5で${6*m}点　±10で${3*m}点`,
          help: '通常の得点で3投の合計を指定点に近づけます。ぴったりなら9点、差が5点以内なら6点、10点以内なら3点を3投目に獲得。盤外は合計に0点を足します。',
        };
      }
    }
  }

  function lightBoard(s) {
    const {numbers, bull, double, triple} = Darts.board;
    const radius = double[1];
    const layer = $('zones');
    const parts = [];
    const band = (style, ...args) => parts.push(`<path class="${style}" d="${arc(...args)}"/>`);
    const mark = (style, icon, i) => {
      const [x, y] = at(132, i);
      parts.push(`<g class="mark ${style}" transform="translate(${x} ${y})"><circle r="13"/><use href="#${icon}" x="-9" y="-9" width="18" height="18"/></g>`);
    };
    // Keep the printed numbers unobscured even when their beds are dimmed.
    const dim = () => parts.push(`<circle class="shade" r="${radius}"/>`);
    if (s.kind === 'treasure') {
      dim();
      for (const id of s.centres) {
        const taken = s.taken.includes(id);
        band(taken ? 'spent' : 'prize', bull[1], radius, id-1, 3);
        if (!taken) band('jackpot',bull[1],radius,id);
        mark(taken ? 'used' : 'gem',taken ? 'check' : 'treasure',id);
      }
    } else if (s.kind === 'mine') {
      parts.push('<defs><pattern id="hatch" width="9" height="9" patternTransform="rotate(35)" patternUnits="userSpaceOnUse"><rect width="3" height="9" fill="#480d15" opacity=".32"/></pattern></defs>');
      for (let i=0; i<4; i++) {
        const from = s.start+i*5;
        band('danger', bull[1], radius, from, s.shot+1);
        band('hatch', bull[1], radius, from, s.shot+1);
        mark('bomb','mine',from+s.shot/2);
      }
      band('danger',0,bull[1]);
      parts.push('<path class="cross" d="M-6 -6 6 6M6 -6 -6 6"/>');
    } else if (s.kind === 'hop') {
      dim();
      const [inner, middle, outer] = Party.bullRadii;
      parts.push(`<g transform="translate(${s.target.x} ${s.target.y})">`);
      band('outer',middle,outer);
      band('middle',inner,middle);
      band('core',0,inner);
      parts.push('<path class="sight" d="M0 -91v14M0 91v-14M91 0H77M-91 0h14M-6 0H6M0 -6V6"/></g>');
    } else if (s.kind === 'rings') {
      dim();
      Party.rings.forEach((r,i) => {
        const spent = s.taken.includes(i);
        band(spent ? 'spent' : ['core','middle','outer'][i], Party.rings[i-1] || 0,r);
        if (spent) {
          const mid = ((Party.rings[i-1] || 0)+r)/2;
          parts.push(`<use class="tick" href="#check" x="-10" y="${-mid-10}" width="20" height="20"/>`);
        }
      });
    } else if (s.kind === 'pins9') {
      dim();
      for (let j=0; j<9; j+=3) {
        const group=s.pins.slice(j,j+3);
        const cx=group.reduce((n,p)=>n+p.x/3,0), cy=group.reduce((n,p)=>n+p.y/3,0);
        if (group.some((_,i)=>!s.taken.includes(j+i))) {
          parts.push(`<circle class="pin-group" cx="${cx}" cy="${cy}" r="${Party.reach}"/>`);
        }
      }
      s.pins.forEach(({x,y},i)=>{
        parts.push(s.taken.includes(i) ? `<circle class="pin-hole" cx="${x}" cy="${y}" r="6"/>` :
          `<use href="#skittle" x="${x-11}" y="${y-18}" width="22" height="36"/>`);
      });
    } else if (s.kind === 'relay') {
      if (s.anchor == null) {
        band('spent',0,bull[1]);
      } else {
        dim();
        for (const side of [-1,1]) {
          band('jackpot',bull[1],radius,s.anchor+side);
          band('qualify',bull[1],radius,s.anchor+side*2);
        }
        mark('gem','relay',s.anchor);
      }
    } else if (s.kind === 'mono') {
      const shade = [];
      for (let i=0;i<20;i++) {
        if ((i%2===1)===s.whiteNow) {
          for (const [a,b] of [[bull[1],triple[0]],[triple[1],double[0]]]) {
            shade.push(arc(a,b,i));
          }
        }
      }
      parts.push(`<path class="mono-shade" d="${arc(0,radius)}${shade.join('')}"/>`);
      parts.push(`<path class="mono-edge" d="${shade.join('')}"/>`);
    } else if (s.kind === 'highlow' || s.kind==='steps9' || s.shot === 2) {
      dim();
      // For a finish show every eligible double, triple and bull, including
      // duplicate routes to the same number.
      function show(inner,outer,i) {
        const [x,y] = at((inner+outer)/2,i ?? 0);
        const v = Party.value(s,Darts.bedAt(x,y),x,y);
        if (v) band(v === 9 ? 'jackpot' : v === 3 && s.kind === 'near' ? 'close-hit' : 'qualify', inner,outer,i);
      }
      show(0,bull[0]);
      show(...bull);
      numbers.forEach((n,i) => {
        show(bull[1],triple[0],i);
        show(...triple,i);
        show(triple[1],double[0],i);
        show(...double,i);
      });
    }
    layer.innerHTML = parts.join('');
    layer.dataset.kind = s.kind;
  }

  // Give each knocked-down pin a short impulse away from the actual hit.
  function scatter(pins,dart) {
    const layer=$('zones');
    for (const id of dart?.taken ?? []) {
      const {x,y}=pins[id];
      const angle=Math.atan2(y-dart.y,x-dart.x);
      const dx=52*Math.cos(angle), dy=46*Math.sin(angle);
      const spin=dx<0?-145:145;
      const pin=document.createElementNS(layer.namespaceURI,'use');
      pin.setAttribute('href','#skittle');
      for (const [key,v] of Object.entries({x:x-11,y:y-18,width:22,height:36})) pin.setAttribute(key,v);
      pin.style.transformOrigin=x+'px '+y+'px';
      layer.appendChild(pin);
      const flight=pin.animate(Array.from({length:9},(_,i)=>{
        const t=i/8;
        return {
          transform:`translate(${dx*t}px,${(dy-48)*t+76*t*t}px) rotate(${spin*t}deg)`,
          opacity:Math.min(1,(1-t)*2),
        };
      }),{duration:360});
      flight.onfinish=()=>pin.remove();
    }
  }

  function update(game, deal = false) {
    const s = Darts.challenge(game);
    const mission = $('mission');
    mission.hidden = !s;
    $('zones').toggleAttribute('hidden', !s);
    if (!s) return;
    const copy = info(s);
    mission.dataset.kind = s.kind;
    mission.querySelector('use').setAttribute('href','#' + s.kind);
    $('mission-name').textContent = s.name;
    $('mission-rule').textContent = copy.rule;
    $('double').hidden = s.multiplier === 1;
    // Keep the final target in place while the last dart is being shown.
    if (game.darts.length < 3 || s.kind==='pins9') lightBoard(s);
    if (s.kind==='pins9' && !reduced.matches) scatter(s.pins,game.darts.at(-1));
    if (deal && !reduced.matches) {
      mission.querySelector('.mission-mark').animate([
        {transform:'perspective(170px) rotateY(155deg)', opacity:.2},
        {transform:'perspective(170px) rotateY(-14deg)',opacity:1,offset:.8},
        {transform:'perspective(170px) rotateY(0deg)'},
      ],{duration:460,easing:'ease-out'});
      $('zones').animate([{opacity:.1},{opacity:1}],{duration:330});
    }
  }

  function payout(game, dart) {
    const s = Darts.challenge(game);
    const setup = s.kind === 'near' && game.darts.length < 3;
    const value = (dart.points > 0 ? '+' : '') + dart.points;
    if (dart.mine) return '地雷！　ラウンド0点';
    if (s.kind === 'pins9') return `${dart.taken?.length ?? 0}本倒した　${value}`;
    if (s.kind === 'near') {
      const gap = Math.abs(s.goal-s.raw);
      if (setup) return `${dart.label}　合計 ${s.raw}`;
      return `${gap ? gap+'点差' : 'ぴったり！'}　${value}`;
    }
    return dart.label + '　' + value;
  }

  function ranking(game) {
    const scores = game.scores;
    return scores.map((points, player) => ({
      player, points, rank: 1 + scores.filter(n => n > points).length,
    })).sort((a,b) => a.rank-b.rank);
  }

  function table(game) {
    const turns = Darts.turnHistory(game);
    const head = game.cards.map((c,i) => {
      const revealed = i < Darts.roundNumber(game);
      return `<th aria-label="${revealed ? c.name : '未発表'}">R${i+1}${i===2 ? ' ×2' : ''}</th>`;
    }).join('');
    const rows = ranking(game).map(({player,points,rank}) => {
      const history = turns.filter(t => t.player === player);
      const cells = game.cards.map((c, i) => `<td>${history[i]?.points ?? '–'}</td>`).join('');
      return `<tr class="${rank===1 ? 'leader' : ''}" data-player="${player+1}">
        <th><small>${rank}位</small>${player+1}P</th>${cells}<td>${points}</td></tr>`;
    }).join('');
    return `<table class="party-table"><thead><tr><th>順位</th>${head}<th>合計</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function handoff(game) {
    const round = Darts.roundNumber(game);
    const next = (game.player+1)%game.scores.length + 1;
    const newRound = (game.rounds.length+1)%game.scores.length === 0;
    $('handoff-round').textContent = `PARTY 9   /   ROUND ${round}`;
    $('handoff-title').textContent = `${game.player+1}P　${Darts.challenge(game).name}　+${Darts.roundPoints(game)}`;
    $('standings').innerHTML = table(game);
    $('handoff-next').textContent = newRound ?
      (round === 2 ? '次は最終ラウンド。得点2倍！' : game.fixed ? '次は第2ラウンドです' : '次のお題に進みます') :
      `${next}P に端末を渡してください`;
    $('pass').querySelector('span').textContent = `${next}P の番を始める`;
  }

  function result(game, level) {
    const solo = game.scores.length === 1;
    const goal = Party.goals[level];
    const winners = ranking(game).filter(p => p.rank === 1).map(p => (p.player+1)+'P');
    const tie = winners.length === game.scores.length;
    $('result-title').textContent = solo ?
      (game.score === 36 ? 'パーフェクト！' : game.score >= goal ? '目標達成！' : `${goal}点まであと${goal-game.score}点`) :
      tie ? '全員同点！' : winners.join('・') + (winners.length > 1 ? ' が同率1位！' : ' の勝ち！');
    if (solo) $('result-figure').innerHTML = `${game.score}<small> / 36</small>`;
    else $('summary').innerHTML = table(game);
    const turns = Darts.turnHistory(game);
    const history = $('history');
    history.style.gridTemplateColumns = '1fr';
    history.innerHTML = game.cards.map((c,i) =>
      `<div class="recap" data-kind="${c.kind}">${use(c.kind)}<span>R${i+1}</span>
        ${c.name}${i===2 ? '<small>×2</small>' : ''}
        ${solo ? `<b>+${turns[i].points}</b>` : ''}</div>`).join('');
  }

  return {arc, brief, info, update, payout, handoff, result};
})();
