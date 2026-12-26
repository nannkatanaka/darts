const ClubView = (() => {
  'use strict';

  const $ = id=>document.getElementById(id);
  const names = {turf:'陣取り', cricket:'クリケット', half:'ハーフイット', shanghai:'上海', bull:'連続ブル'};
  const short = {
    turf:'隣まで奪える陣取り', cricket:'7つの的を閉じる', half:'外すと持ち点半減',
    shanghai:'3種類そろえて勝利', bull:'連続ブルで加点',
  };
  const halfNames = ['フリー','19','ダブル','トリプル','ブル'];
  const playerColors = ['#f8c469','#87cfff','#92e1a0','#f6a3cb'];
  const icon = mode=>`<svg aria-hidden="true"><use href="#${mode}"/></svg>`;
  const unit = (mode,solo=true)=>mode==='turf'?'区画':mode==='cricket' && solo?'マーク':'点';
  const value = n=>n>0?'+'+n:n<0?'−'+Math.abs(n):'0';
  const label = n=>n===25?'BULL':n;
  const centre = (i,r=130)=>[r*Math.sin(i*Math.PI/10),-r*Math.cos(i*Math.PI/10)];

  function rule(mode,solo) {
    switch (mode) {
      case 'turf':
        return '当てた数字が自分の陣地に。ダブルは時計回りの隣まで、トリプルは両隣まで取れます。ブルは対象外。'+
          (solo?'9投で何区画取れるか挑戦しよう。':'相手の陣地も奪えます。最後に一番多く持っている人の勝ちです。');
      case 'cricket':
        return '15〜20とブルを各3マークで閉じます。シングルは1、ダブルは2、トリプルは3。ブルは緑1、赤2。'+
          (solo?'全21マークで完全制覇です。':'自分が閉じ、誰かがまだ閉じていない的は、余ったマーク数×数字を得点。ブルは1つ25点です。全て閉じて得点首位なら即勝利。終了時は得点、同点ならマーク数で決めます。');
      case 'half':
        return '最初の3投は自由に得点。次からは19、ダブル、トリプル、ブルの順に、指定エリアの得点だけを加算します。3投とも外すと持ち点が半分に。端数は切り捨てです。';
      case 'shanghai':
        return '1から7まで、毎ラウンド指定の数字だけが得点になります。同じ回にシングル・ダブル・トリプルを1本ずつそろえると、順不同で即勝利！';
      case 'bull':
        return '緑のブルは1点、赤のダブルブルは2点。連続で当てると2本目から毎回さらに1点。連続記録はラウンドをまたいで続きます。9本すべて赤なら26点です。';
    }
  }

  function info(game) {
    const {mode,club,player,darts,scores}=game;
    const r=Darts.roundNumber(game);
    switch(mode) {
      case 'turf': {
        const count=club.owners.filter(p=>p==null).length;
        return {
          name:'陣取り　残り'+count+'区画',
          rule:'ダブルは右回りに2区画　トリプルは両隣まで',
          tip:scores.length===1?'まだ色のない数字を狙おう':'数字に当てて相手の色も奪える',
        };
      }
      case 'cricket': {
        const closed=club.marks[player].filter(n=>n===3).length;
        const tip = scores.length===1 ? '光る的を各3マークで閉じよう' :
          '金はマーク　緑は得点　'+closed+'/7 閉鎖';
        return {name:names.cricket, rule:'15〜20とブルを各3マークで閉じる',tip};
      }
      case 'half': {
        const tip = !darts.some(d=>d.points>0) ? '全て外すと'+Math.floor(game.score/2)+'点に' : '半減を回避！　さらに加点しよう';
        return {
          name:r===1?'フリー':halfNames[r-1]+'を狙え',
          rule:['まずは3投、どこでも得点','19の列だけが得点','外側の細いリングだけが得点','内側の細いリングだけが得点','緑は25点　赤は50点'][r-1],
          tip:r===1?'次は19、3投とも外すと半減':tip,
        };
      }
      case 'shanghai': {
        const left = [1,2,3].filter(m=>!darts.some(d=>d.band===m));
        const words=['','シングル','ダブル','トリプル'];
        const tip = darts.length+left.length>3 ? r+'のトリプルで'+(3*r)+'点' :
          left.length===1 ? 'あと'+words[left[0]]+'で上海！' : '同じ回で3種類そろえると即勝利';
        return {name:r+' の列だけが得点',rule:[1,2,3].map(m=>(left.includes(m)?'○ ':'✓ ')+words[m]).join('　'),tip};
      }
      case 'bull':
        return {name:'連続ブル　'+club.streaks[player]+'本',rule:'緑は1点　赤は2点　連続でさらに＋1点',
          tip:club.streaks[player]?'次のブルは緑2点、赤3点':'真上にパワー50でブル'};
    }
  }

  // Both the preview and the playable target use these 428-unit paths.
  function zones(game) {
    const {mode,club}=game;
    const r=Darts.roundNumber(game);
    const parts=[];
    const {numbers, double, triple, bull} = Darts.board;
    const add=(style,...bounds)=>parts.push(`<path class="${style}" d="${PartyView.arc(...bounds)}"/>`);
    const dim=()=>parts.push('<circle class="shade" r="170"/>');
    const mark=(n,x,y,color)=>parts.push(`<g transform="translate(${x} ${y})">
      <circle r="11" fill="#14211e" stroke="${color}"/><text y="5" fill="${color}">${n}</text></g>`);
    if (mode==='turf') {
      add('spent',0,bull[1]);
      club.owners.forEach((p,i)=>{
        if (p==null) return;
        const color=playerColors[p];
        parts.push(`<path data-sector="${i}" fill="${color}" fill-opacity=".62" stroke="${color}" stroke-width="2" d="${PartyView.arc(bull[1],170,i)}"/>`);
        mark((p+1)+'P',...centre(i),color);
      });
    } else if (mode==='cricket') {
      dim();
      Club.targets.forEach((n,j)=>{
        const status=Club.status(game,j);
        const style={open:'cricket-open',score:'qualify',dead:'spent'}[status];
        const i=numbers.indexOf(n);
        if(n===25) add(style,0,bull[1]);
        else {
          add(style,bull[1],170,i);
          if(status!=='open') {
            const [x,y]=centre(i);
            parts.push(`<use class="tick" href="#check" x="${x-10}" y="${y-10}" width="20" height="20"/>`);
          }
        }
      });
    } else if(mode==='shanghai') {
      dim();
      const i=numbers.indexOf(r);
      for(const [a,b,m] of [[16,97,1],[97,107,3],[107,160,1],[160,170,2]]) {
        add(game.darts.some(d=>d.band===m)?'qualify':'prize',a,b,i);
      }
      mark(r,...centre(i),'#ffdb87');
    } else if(mode==='bull'||(mode==='half' && r===5)) {
      add('surround',bull[1],170);
      parts.push('<circle class="scope" r="23"/><circle class="scope fine-line" r="38"/><path class="sight" d="M-48 0h21M48 0H27M0 -48v21M0 48V27"/>');
    } else if(mode==='half' && r>1) {
      dim();
      const target=Club.halfTargets[r-1];
      if(typeof target==='number') add('prize',bull[1],170,numbers.indexOf(target));
      else add('prize',...(target==='double'?double:triple));
    }
    return parts.join('');
  }

  function preview(mode) {
    const example=Darts.newGame(mode,0,2);
    if(mode==='turf') {
      for(const i of [19,0,1,9]) example.club.owners[i]=0;
      for(const i of [5,6,7,13]) example.club.owners[i]=1;
    } else if(mode==='half') {
      example.rounds=Array(4).fill({});
    } else if(mode==='cricket') {
      example.club.marks[0]=[3,1,2,3,0,0,0];
    }
    return zones(example);
  }

  function marksLine(marks) {
    return marks.map((count,i)=>`<span class="marked" data-marks="${count}" aria-label="${label(Club.targets[i])}、${count}マーク">
      <b>${label(Club.targets[i])}</b><i aria-hidden="true"></i></span>`).join('');
  }

  function update(game,deal) {
    const mission=$('mission'), layer=$('zones');
    const copy=info(game);
    const cricket=game.mode==='cricket';
    mission.hidden=false;
    mission.dataset.kind=game.mode;
    mission.querySelector('use').setAttribute('href','#'+game.mode);
    $('mission-name').textContent=copy.name;
    $('mission-rule').textContent=copy.rule;
    $('double').hidden=true;
    $('marks').hidden=!cricket;
    if(cricket) $('marks').innerHTML=marksLine(game.club.marks[game.player]);
    layer.removeAttribute('hidden');
    layer.dataset.kind=game.mode;
    layer.innerHTML=zones(game);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if(deal) {
      layer.animate([{opacity:0},{opacity:1}],{duration:280});
    }
    const dart=game.darts.at(-1);
    dart?.captured?.forEach((i,j)=>{
      const area=layer.querySelector('[data-sector="'+i+'"]');
      area.animate([{fillOpacity:0},{fillOpacity:1,offset:.36},{fillOpacity:.62}],
        {delay:j*48,duration:360,fill:'backwards'});
    });
  }

  function payout(game,dart) {
    if (dart.finish) return dart.finish==='shanghai'?'上海！　3種類達成':'全ての的を閉じた！';
    if (dart.halved) return '半減　持ち点 '+game.score+'点';
    if (game.mode==='cricket' && dart.marks) {
      return (dart.closed?'クローズ':dart.marks+'マーク')+(game.scores.length>1&&dart.points?'　+'+dart.points+'点':'　'+dart.label);
    }
    if (game.mode==='turf' && dart.points) {
      return dart.stolen ? dart.stolen+'区画を奪取！　+'+dart.points : dart.points+'区画を獲得！';
    }
    if (game.mode==='bull' && dart.streak>1) return dart.streak+'連続ブル！　+'+dart.points;
    return dart.label+'　'+value(dart.points);
  }

  function figures(game,player) {
    const turns=Darts.turnHistory(game).filter(t=>t.player===player);
    const darts=turns.flatMap(t=>t.darts);
    const count=test=>darts.filter(test).length;
    const sum=fn=>darts.reduce((s,d)=>s+fn(d),0);
    const peak=fn=>Math.max(0,...darts.map(fn));
    const best=Math.max(0,...turns.map(t=>t.points));
    switch(game.mode) {
      case 'turf': return [['獲得した区画',sum(d=>d.points)],['奪取',sum(d=>d.stolen||0)],['最高ラウンド',best]];
      case 'cricket': return [['閉じた的',count(d=>d.closed)+'/7'],['マーク数',Club.marks(game,player)],['投数',darts.length]];
      case 'bull': return [['最長連続',peak(d=>d.streak||0)],['赤ブル',count(d=>d.label==='D-BULL')],['緑ブル',count(d=>d.label==='BULL')]];
      case 'half': return [['半減した回',count(d=>d.halved)],['最高ラウンド',best],['獲得点',sum(d=>Math.max(d.points,0))]];
      case 'shanghai': return [['命中',count(d=>d.points>0)],['トリプル',count(d=>d.band===3)],['最高ラウンド',best]];
    }
  }

  function standings(game) {
    const cricket=game.mode==='cricket';
    const [caption]=figures(game,0)[0];
    const header=cricket?Club.targets.map(n=>`<th>${label(n)}</th>`).join(''):`<th>${caption}</th>`;
    const rows=Club.ranking(game).map(({player,points,rank})=>{
      const cells=cricket?game.club.marks[player].map(n=>`<td><span class="marked" data-marks="${n}" aria-label="${n}マーク"><i></i></span></td>`).join(''):
        `<td>${figures(game,player)[0][1]}</td>`;
      return `<tr class="${rank===1?'leader':''}"><th><small>${rank}位</small><b style="color:${playerColors[player]}">${player+1}P</b></th>${cells}<td>${points}</td></tr>`;
    }).join('');
    return `<table class="party-table club-table ${cricket?'marks-table':''}"><thead><tr><th>順位</th>${header}<th>${game.mode==='turf'?'保有':'得点'}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function handoff(game) {
    const r=Darts.roundNumber(game);
    const next=(game.player+1)%game.scores.length+1;
    const mode=Club.modes[game.mode];
    $('handoff-round').textContent=mode.name+'   /   ROUND '+r;
    $('handoff-title').textContent=(game.player+1)+'P　'+(game.mode==='turf'?game.score+'区画を保有':
      'この回 '+value(Darts.roundPoints(game))+'点');
    $('standings').innerHTML=standings(game);
    $('handoff-next').textContent=next+'P に端末を渡してください';
    $('pass').querySelector('span').textContent=next+'P の番を始める';
  }

  function result(game,level) {
    const {mode,score,club}=game;
    const solo=game.scores.length===1;
    const goal=Club.modes[mode].goals[level];
    const won=Club.won(game,level);
    const special=club.winner==null ? '' : mode==='cricket'?'全クローズ':'上海';
    const suffix=unit(mode);
    if(!solo) {
      const winners=Club.ranking(game).filter(p=>p.rank===1).map(p=>(p.player+1)+'P');
      const prefix=special?special+'！　':'';
      $('result-title').textContent=!won?'全員同点！':prefix+winners.join('・')+(winners.length>1?' が同率1位！':' の勝ち！');
      $('summary').innerHTML=standings(game);
      return won;
    }
    $('result-title').textContent=special?special+'達成！':won?'目標達成！':goal+suffix+'まであと'+(goal-score);
    $('result-figure').innerHTML=score+'<small>'+suffix+'</small>';
    $('stats').hidden=false;
    $('stats').innerHTML=figures(game,0).map(([title,v])=>`<div><dt>${title}</dt><dd>${v}</dd></div>`).join('');
    const history=$('history');
    const turns=Darts.turnHistory(game);
    history.style.gridTemplateColumns='repeat('+Math.min(turns.length,turns.length===5?5:4)+',1fr)';
    history.innerHTML=turns.map(({points,darts},i)=>{
      const heading=mode==='half'?halfNames[i]:'R'+(i+1);
      const half=darts.some(d=>d.halved);
      return `<div class="${half?'lost':''}"><span>${heading}</span>${half?'÷2':points}</div>`;
    }).join('');
    return won;
  }

  return {names,short,unit,icon,rule,info,update,payout,preview,handoff,result};
})();
