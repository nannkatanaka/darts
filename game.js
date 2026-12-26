'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const board = $('board');
  const effects = DartEffects.mount();
  const ready = $('ready');
  const hint = $('hint');
  const advance = $('advance');
  const edge = Darts.board.edge;
  const range = 2 * edge;
  const percent = v => (50 + v * 100 / range) + '%';
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = matchMedia('(max-aspect-ratio: 11/10)');
  const isDialogOpen = () => document.querySelector('dialog[open]');
  document.addEventListener('pointerdown', () => document.body.classList.add('by-touch'), true);
  document.addEventListener('keydown', () => document.body.classList.remove('by-touch'), true);

  // Storage is optional, including when the game is opened via file://.
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem('darts-club.' + key)) ?? fallback; }
    catch { return fallback; }
  }

  function write(key, value) {
    try { localStorage.setItem('darts-club.' + key, JSON.stringify(value)); }
    catch { /* Keep playing with in-memory records in private browsing. */ }
  }

  const goals = Darts.modes.quick.goals;
  const savedLevel = read('level', 'hard');
  let level = Object.hasOwn(goals, savedLevel) ? savedLevel : 'hard';
  // Keep the earlier version's bests under NORMAL, using their original key.
  const recordKey = name => name === 'normal' ? 'records' : 'records.' + name;
  const bests = Object.fromEntries(Object.keys(goals).map(name => [name, read(recordKey(name), {})]));
  let records = bests[level];
  let quickGoal = goals[level];
  const personalGoal = () => Math.min(540, Math.max(quickGoal, (records.quick ?? 0) + 1));
  let target = personalGoal();
  let soundOn = read('sound', true);
  let game = Darts.newGame('quick');
  let opener = 0;
  const savedSize = read('party-size', 1);
  let partySize = [1,2,3,4].includes(savedSize) ? savedSize : 1;
  let clubSize = 1;
  let firstCard = '';
  let newBest = false;
  let flightFrame, feedbackTimer;
  let flying = false;
  let pose, lastShot, pickup;

  // Keep one mix bus so muting also silences a cheer already playing.
  let audio, noise, mix, crowd;
  const clips = {};
  async function loadClip(name) {
    const src = $('sound').dataset[name];
    if (location.protocol === 'file:' && !src.startsWith('data:')) return;
    try {
      const response = await fetch(src);
      if (response.ok) clips[name] = await audio.decodeAudioData(await response.arrayBuffer());
    } catch { /* The synthesized strike works without downloaded samples. */ }
  }

  function playClip(name, volume, speed = 1) {
    if (!soundOn || !audio || !clips[name]) return false;
    if (name === 'crowd' && crowd) return true;
    const source = audio.createBufferSource();
    source.buffer = clips[name];
    source.playbackRate.value = speed;
    const gain = audio.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(mix);
    if (name === 'crowd') {
      crowd = source;
      source.onended = () => { if (source === crowd) crowd = null; };
    }
    source.start();
    return true;
  }

  function unlockAudio() {
    if (!soundOn) return;
    try {
      if (!audio) {
        const Context = window.AudioContext || window.webkitAudioContext;
        audio = new Context();
        mix = audio.createGain();
        mix.connect(audio.destination);
        loadClip('strike');
        loadClip('crowd');
        noise = audio.createBuffer(1, Math.round(audio.sampleRate * .35), audio.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { audio = null; }
  }

  function sound(kind, from, to, volume, length, attack = .003) {
    if (!soundOn || !audio) return;
    const now = audio.currentTime;
    const gain = audio.createGain();
    let source, frequency;
    if (kind === 'noise') {
      source = audio.createBufferSource();
      source.buffer = noise;
      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      source.connect(filter).connect(gain);
      frequency = filter.frequency;
    } else {
      source = audio.createOscillator();
      source.type = kind;
      source.connect(gain);
      frequency = source.frequency;
    }
    frequency.setValueAtTime(from, now);
    frequency.exponentialRampToValueAtTime(to, now + length);
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, now + length);
    gain.connect(mix);
    source.start(now);
    source.stop(now + length);
  }

  function updateSoundButton() {
    $('sound').setAttribute('aria-pressed', soundOn);
    $('sound').querySelector('use').setAttribute('href', soundOn ? '#volume' : '#mute');
    $('sound').title = soundOn ? '効果音をオフ' : '効果音をオン';
  }

  $('sound').onclick = () => {
    soundOn = !soundOn;
    write('sound', soundOn);
    updateSoundButton();
    unlockAudio();
    if (audio) mix.gain.setTargetAtTime(soundOn ? 1 : 0, audio.currentTime, .006);
    if (!soundOn) crowd?.stop();
    sound('sine', 880, 650, .08, .14);
  };

  function soundOfHit(event, hit) {
    const strength = .78 + hit.power*.002;
    const pitch = .94 + hit.power*.002 - Math.abs(hit.x)*.0005;
    const wood = playClip('strike', strength, pitch);
    sound('noise', 3700, 650, wood ? .21 : .47, .082);
    sound('sine', 182, 62, wood ? .12 : .32, .16);
    if (!event.tier) return;
    if (['BOOM!','BUST','HALF IT'].includes(event.title)) {
      sound('noise',750,60,.64,.35);
      sound('sine',125,32,.32,.39);
    } else {
      // Short, inharmonic resonances for the wire and metal surround.
      sound('sine',1660,1290,.028*event.tier,.18);
      sound('sine',2865,2430,.014*event.tier,.26);
      if (event.cheer) playClip('crowd',.58);
    }
  }

  function announce(text) {
    $('announcement').textContent = text;
  }

  function message(icon, text, hit = false, feedback = '') {
    hint.hidden = false;
    hint.classList.toggle('hit', hit);
    hint.querySelector('use').setAttribute('href', '#' + icon);
    hint.querySelector('span').textContent = text;
    $('feedback').hidden = !feedback;
    $('feedback').textContent = feedback;
    advance.hidden = true;
  }

  function reading(hit, active = false, heading = 0) {
    const visible = !!hit || active;
    $('throw-tip').hidden = visible || game.finished;
    $('reading').hidden = !visible;
    if (!visible) return;
    const angle = hit?.angle ?? heading;
    const degrees = Math.round(Math.abs(angle));
    $('power').textContent = hit ? Math.round(hit.power+1e-4) : '–';
    $('gauge').style.setProperty('--power', (hit?.power ?? 0) + '%');
    $('gauge').classList.toggle('idle', !hit);
    $('angle').textContent = degrees ? (angle < 0 ? '左 ' : '右 ') + degrees + '°' : '真上';
    $('reading').querySelector('svg').style.transform = 'rotate(' + angle + 'deg)';
  }

  const countUp = () => Darts.modes[game.mode].start === 0;
  const versus = () => game.mode === 'duel';
  const party = () => game.mode === 'party';
  const challengeMode = () => !!game.club;
  const guided = () => party() || challengeMode();
  const recordName = () => game.fixed ? 'party.'+game.fixed : game.mode;
  const multiplayer = () => game.scores.length > 1;
  const playerName = () => (game.player + 1) + 'P';
  const hasStarted = () => flying || game.rounds.length > 0 || game.darts.length > 0;
  const remainingDarts = () => Darts.isTiebreak(game) ? 1 - game.darts.length :
    3 * (Darts.modes[game.mode].rounds - Darts.roundNumber(game) + 1) - game.darts.length;
  const finalDart = () => (game.mode === 'quick' || versus()) && remainingDarts() === 1;

  function pace() {
    const remaining = remainingDarts();
    if (versus()) {
      const extra = Darts.isTiebreak(game);
      if (game.rounds.length % 2 === 1 && remaining <= 3) {
        const need = game.scores[1 - game.player] - game.score + 1;
        if (remaining === 1 && need > 0 && need <= 61) {
          const turn = (extra ? '延長　' : '') + playerName() + '　';
          if (need === 61) return turn + '20のトリプルで同点';
          const tie = need - 1;
          const canTie = tie > 0 && Darts.minimumHit(tie) === tie;
          const win = Darts.minimumHit(need);
          return turn + win + (win === 60 ? '点で勝ち' : '点以上で勝ち') + (canTie ? '　' + tie + '点で同点' : '');
        }
        if (need > 0 && need <= remaining * 60) {
          return playerName() + '　残り' + remaining + '投であと' + need + '点取れば勝ち';
        }
      }
      if (extra) return '延長戦　' + playerName() + ' の番です　1投勝負';
      return playerName() + ' の番　残り' + remaining + '投';
    }
    const need = target - game.score;
    const prefix = remaining === 1 ? 'ラスト1投　' : '残り' + remaining + '投　';
    if (need <= 0) return prefix + '目標達成！';
    if (need <= remaining * 60) {
      const label = target > quickGoal && records.quick < 540 ? '自己ベスト更新' : target + '点';
      return prefix + label + 'まであと' + need + '点';
    }
    const toBest = (records.quick ?? 0) + 1 - game.score;
    if (records.quick && toBest > 0 && toBest <= remaining * 60) {
      return prefix + '自己ベスト更新まであと' + toBest + '点';
    }
    return prefix + (remaining === 1 ? '20のトリプルで60点' : 'ラストまで高得点を狙おう');
  }

  function instructions() {
    if (game.finished) return showResultButton();
    if (challengeMode()) {
      return message(game.mode,(multiplayer()?playerName()+'　':'')+ClubView.info(game).tip);
    }
    if (party()) {
      const state = Darts.challenge(game);
      const turn = multiplayer() ? playerName() + '　' : '';
      return message(state.kind, turn + PartyView.info(state).tip);
    }
    if ((game.mode === 'quick' || versus()) && (game.darts.length || game.rounds.length)) {
      return message(versus() ? 'people' : 'target', pace());
    }
    const prefix = versus() ? playerName() + ' の番　' : '';
    message('flick', prefix + '盤面かダーツを上にフリック');
  }

  function recordLine(icon, label, value, title) {
    const row = $('record').parentElement;
    row.title = title;
    row.querySelector('use').setAttribute('href', '#' + icon);
    row.querySelector('span').textContent = label;
    $('record').textContent = value;
  }

  function updateScoreboard() {
    const mode = Darts.modes[game.mode];
    const round = Darts.roundNumber(game);
    const best = records[recordName()];
    const extra = Darts.isTiebreak(game);
    const card = Darts.challenge(game);
    const near = card?.kind === 'near';
    document.body.classList.toggle('player-two', multiplayer() && game.player === 1);
    document.body.classList.toggle('in-party', guided());
    document.body.dataset.mode = game.mode;
    document.body.dataset.player = game.player + 1;
    $('party').setAttribute('aria-pressed', party());
    $('versus').title = versus() ? '1人で遊ぶ' : '2人対戦';
    $('versus').setAttribute('aria-label', $('versus').title);
    $('versus').setAttribute('aria-pressed', versus());
    $('versus').querySelector('span').textContent = versus() ? '1人で遊ぶ' : '2人対戦';
    $('mode-name').textContent = mode.name;
    document.body.dataset.level = level;
    $('level-name').textContent = level.toUpperCase();
    $('mode').setAttribute('aria-label', mode.name + '・' + level.toUpperCase() + '・難易度とモードを変更');
    $('score-label').textContent = multiplayer() ? 'PLAYER ' + (game.player+1) :
      game.mode==='cricket'?'MARKS':game.mode==='turf'?'AREA':countUp()?'SCORE':'LEFT';
    effects.score(game.score, game.darts.length > 0);
    if (guided() && multiplayer()) {
      recordLine('trophy','TOP',Math.max(...game.scores),'現在の最高点');
    } else if (guided() && best == null) {
      recordLine('target','TARGET', mode.goals[level], '今回の目標');
    } else if (versus()) {
      recordLine('people', (2 - game.player) + 'P', game.scores[1 - game.player], '相手の得点');
    } else if (game.mode === 'quick' && best == null) {
      recordLine('target', 'TARGET', target, '9投の目標点');
    } else {
      recordLine('trophy', 'BEST', best == null ? '–' : best + (countUp() ? '' : ' 投'), '自己ベスト');
    }
    $('round-name').textContent = extra ? 'TIE BREAK' : 'ROUND';
    $('round').textContent = extra ? round - mode.rounds : round;
    $('round-limit').hidden = extra;
    $('limit').textContent = mode.rounds;
    const steps = $('steps');
    steps.replaceChildren();
    for (let i = 1; i <= mode.rounds; i++) {
      const step = document.createElement('i');
      step.className = i === round ? 'current' : i < round ? 'done' : '';
      steps.appendChild(step);
    }
    [...$('throws').children].forEach((row, index) => {
      const dart = game.darts[index];
      row.classList.toggle('scored', !!dart);
      row.classList.toggle('unused', extra && index > 0);
      row.classList.toggle('big-hit', !!dart && (guided() ? dart.points > 0 || !!dart.marks : dart.label.endsWith('BULL') || dart.label.startsWith('TRIPLE')));
      row.classList.toggle('exploded', !!(dart?.mine || dart?.halved));
      row.querySelector('span').textContent = dart?.label ?? '';
      row.querySelector('strong').textContent = dart?.halved?'÷2':
        (dart?.marks && !dart.points ? dart.marks+'M' : near ? dart?.raw : dart?.points) ?? '–';
    });
    $('total').previousElementSibling.textContent = near ? '合計' : 'TOTAL';
    $('total').textContent = game.bust ? 'BUST' : near ? card.raw : Darts.roundPoints(game);
    if (challengeMode()) ClubView.update(game, !game.darts.length);
    else {
      $('marks').hidden=true;
      PartyView.update(game, !game.darts.length);
    }
    board.classList.toggle('locked', Darts.roundOver(game));
    board.setAttribute('aria-label', game.finished ? '結果を見る' :
      challengeMode() ? ClubView.info(game).name+'、'+ClubView.info(game).rule :
      card ? card.name + '、' + PartyView.info(card).rule : 'ダーツボード');
  }

  function updateBest() {
    if (multiplayer()) return;
    const best = records[recordName()];
    const candidate = countUp() ? game.score : Darts.stats(game).count;
    const success = countUp() || game.score === 0;
    newBest = success && candidate > 0 && (best == null || (countUp() ? candidate > best : candidate < best));
    if (newBest) {
      records[recordName()] = candidate;
      write(recordKey(level), records);
    }
  }

  function showResultButton() {
    reading(null);
    hint.hidden = true;
    advance.hidden = false;
    advance.querySelector('span').textContent = '結果を見る';
  }

  function openResult() {
    clearTimeout(feedbackTimer);
    showResultButton();
    if (!isDialogOpen()) showResult();
  }

  function startTurn(initial = false) {
    clearTimeout(feedbackTimer);
    controls.clear();
    if (multiplayer() || !game.rounds.length || guided()) lastShot = null;
    $('throw-tip').textContent = guided() ? '盤面かダーツを上にフリック' : '速いほど上へ、斜めに払うと左右へ';
    reading(lastShot);
    $('pins').replaceChildren();
    effects.clear();
    positionReady();
    ready.hidden = false;
    ready.classList.toggle('enter', !initial);
    updateScoreboard();
    const round = Darts.roundNumber(game);
    instructions();
    announce(versus() ? pace() : (multiplayer() ? playerName() + '、' : '') +
      'ラウンド' + round + '、' + game.score + ClubView.unit(game.mode,!multiplayer()) + (guided() ? '。' + board.getAttribute('aria-label') : ''));
  }

  // Leave the last throw visible while help or settings cover the board.
  function progress() {
    if (guided() && isDialogOpen()) {
      const pending = game;
      isDialogOpen().addEventListener('close', () => {
        if (pending === game && Darts.roundOver(game)) progress();
      }, {once:true});
      return;
    }
    if (game.finished) return openResult();
    const pass = guided() && multiplayer();
    if (pass) (party()?PartyView:ClubView).handoff(game);
    Darts.nextRound(game);
    startTurn();
    if (pass) showDialog('handoff');
  }
  advance.onclick = openResult;
  board.addEventListener('click', () => { if (game.finished) openResult(); });
  board.addEventListener('keydown', event => {
    if (game.finished && (event.code === 'Space' || event.key === 'Enter') && !event.repeat) openResult();
  });
  ready.onanimationend = () => ready.classList.remove('enter');

  function positionDart(x, y, width, tilt) {
    ready.style.left = percent(x);
    ready.style.top = percent(y);
    ready.style.width = width * 100 + '%';
    ready.style.transform = 'translate(-1%,-50%) rotate(' + tilt + 'deg)';
  }

  function setPose(next) {
    pose = next;
    positionDart(pose.x,pose.y,pose.width,pose.tilt);
  }

  function positionReady() {
    const compact = portrait.matches;
    setPose({
      x: range * (compact ? .195 : .26),
      y: range * (compact ? .368 : .31),
      width: compact ? .315 : .54,
      tilt: compact ? 22 : 30,
    });
  }

  function hold(point, hit, angle) {
    const aim = 56 + angle*.72;
    const size = portrait.matches ? .36 : .39;
    if (pickup) {
      // Keep the exact part of the dart that was grabbed under the pointer,
      // including a grip on the flight near the lower edge of a phone.
      const {origin,rest} = pickup;
      const lift = clamp((origin.y - point.y)/96,0,1);
      const width = rest.width + (size-rest.width)*lift;
      const tilt = rest.tilt + (aim-rest.tilt)*lift;
      const delta = (tilt-rest.tilt)*Math.PI/180;
      const dx = (origin.x-rest.x)*width/rest.width;
      const dy = (origin.y-rest.y)*width/rest.width;
      setPose({
        x: point.x - dx*Math.cos(delta) + dy*Math.sin(delta),
        y: point.y - dx*Math.sin(delta) - dy*Math.cos(delta),
        width,tilt,
      });
    } else {
      const radians = aim*Math.PI/180;
      const grip = range*size*.39;
      setPose({
        x: point.x - grip*Math.cos(radians),
        y: point.y - grip*Math.sin(radians),
        width:size, tilt:aim,
      });
    }
    reading(hit,true,angle);
  }

  function place(element, x, y) {
    element.style.left = percent(x);
    element.style.top = percent(y);
  }

  function lightBed(x,y) {
    const {radii, index} = Darts.bedAt(x,y);
    const path = $('bed-light');
    path.getAnimations().forEach(animation => animation.cancel());
    if (!radii || reducedMotion.matches) return;
    path.setAttribute('d', PartyView.arc(...radii,index));
    path.animate([{opacity: .75}, {opacity: .32}, {opacity: 0}], {duration: 470, easing: 'ease-out'});
  }

  function releaseFeedback(hit, dart) {
    if (dart.points) return '';
    if (Math.abs(hit.x) > Math.abs(hit.y)) return hit.x < 0 ? '左に外れた' : '右に外れた';
    return hit.y < 0 ? 'もう少し弱く' : 'もう少し強く';
  }

  function land(hit, tilt) {
    const {x,y} = hit;
    flying = false;
    board.classList.remove('flying');
    ready.hidden = true;
    const dart = Darts.throwDart(game, x, y);
    const pin = new Image();
    pin.src = ready.src;
    pin.alt = '';
    pin.className = 'dart land';
    pin.style.setProperty('--tilt', tilt + 'deg');
    place(pin, x, y);
    $('pins').appendChild(pin);

    if (game.finished) updateBest();
    updateScoreboard();
    const sign = countUp() ? '+' : '−';
    const summary = dart.label + (dart.points ? '　' + sign + dart.points : '');
    const award = Darts.award(game);
    const cue = DartEffects.cue({
      dart, award, count:game.darts.length, card:Darts.challenge(game),
      clubMode:challengeMode() && game.mode,
      total:Darts.roundPoints(game), bust:game.bust, countdown:!countUp(),
      checkout:!countUp() && game.score === 0,
    });
    effects.impact(hit, cue);
    if (!party() && (!challengeMode() || dart.points>0 || dart.marks)) lightBed(x,y);
    soundOfHit(cue,hit);
    const report = challengeMode() ? ClubView.payout(game,dart) : party() ? PartyView.payout(game, dart) :
      game.bust ? 'BUST' : award ? award + '　' + Darts.roundPoints(game) : summary;
    const feedback = award || game.bust || (guided() && (dart.raw || dart.halved)) ? '' : releaseFeedback(hit, dart);
    message(award ? 'trophy' : dart.mine ? 'mine' : 'target', report, true, feedback);
    announce((game.bust ? 'バースト。ラウンド開始時の点数に戻ります。' : report + '。') +
      (countUp() ? '合計' : '残り') + game.score + ClubView.unit(game.mode,!multiplayer()));
    if (Darts.roundOver(game)) {
      feedbackTimer = setTimeout(progress, award || game.bust || dart.finish || dart.halved ? 1350 : guided() ? 1150 : 920);
    } else {
      positionReady();
      ready.classList.add('enter');
      ready.hidden = false;
      feedbackTimer = setTimeout(instructions, finalDart() ? 650 : guided() ? 800 : 1100);
    }
  }

  function launch(hit) {
    const from = pose;
    lastShot = hit;
    reading(hit);
    clearTimeout(feedbackTimer);
    flying = true;
    board.classList.add('flying');
    ready.classList.remove('enter');
    const start = performance.now();
    const tilt = [-23,-40,-10][game.darts.length] + hit.angle*.24 + (hit.power-50)*.17;
    const duration = reducedMotion.matches ? 65 : hit.duration;
    sound('noise', 360+hit.power*2, 1600+hit.power*18, .23+hit.power*.001, duration/1000, .046);
    function frame(now) {
      const t = clamp((now - start) / duration, 0, 1);
      if (t >= 1) {
        land(hit, tilt);
        return;
      }
      setPose(ThrowAim.flight(from,hit,tilt,t));
      effects.streak(pose,now);
      flightFrame = requestAnimationFrame(frame);
    }
    flightFrame = requestAnimationFrame(frame);
  }

  const available = () => !flying && !Darts.roundOver(game) && !isDialogOpen();
  const controls = installControls(board, {
    level: () => level,
    canBegin() {
      // In solo play a new flick can skip the previous round's score display.
      // Keep the full hand-off between players to prevent an accidental throw.
      if (!flying && !game.finished && !multiplayer() && !party() && Darts.roundOver(game) && !isDialogOpen()) {
        progress();
      }
      return available();
    },
    hold,
    turn(angle) {
      effects.clear();
      reading(null,true,angle);
      clearTimeout(feedbackTimer);
      message('heading','左右で角度を調整　スペースを押して離す');
    },
    begin(type, origin) {
      pickup = origin ? {origin,rest:pose} : null;
      effects.clear();
      unlockAudio();
      clearTimeout(feedbackTimer);
      ready.classList.remove('enter');
      if (finalDart() || guided()) return instructions();
      message('flick',type === 'keyboard' ? 'スペースを離すと投げます' : '真上にパワー50でブル');
    },
    fire: launch,
    cancel(explain) {
      positionReady();
      reading(lastShot);
      if (explain) {
        message('flick', '上に払って、動かしたまま離す');
        feedbackTimer = setTimeout(instructions, 1800);
      } else instructions();
    },
  });

  function showDialog(id) {
    controls.cancel();
    isDialogOpen()?.close();
    $(id).showModal();
  }

  document.querySelectorAll('.close, .dismiss').forEach(button => {
    button.onclick = () => button.closest('dialog').close();
  });
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right ||
          event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
  });

  function restart(mode, rematch = false, nextLevel = level, size = game.scores.length, fixed = game.fixed) {
    isDialogOpen()?.close();
    cancelAnimationFrame(flightFrame);
    crowd?.stop();
    flying = false;
    board.classList.remove('flying');
    if (nextLevel !== level) {
      level = nextLevel;
      write('level', level);
      records = bests[level];
      quickGoal = goals[level];
    }
    opener = rematch ? (opener + 1) % game.scores.length : 0;
    game = Darts.newGame(mode, opener, size, firstCard, fixed);
    if (challengeMode()) clubSize=size;
    if (party()) {
      partySize = size;
      firstCard = game.cards[0].kind;
      write('party-size', size);
    }
    target = personalGoal();
    newBest = false;
    startTurn();
  }

  function confirmGame(mode, nextLevel = level, size = game.scores.length, fixed = game.fixed) {
    const difficulty = nextLevel !== level;
    const group = mode==='party'||Object.hasOwn(Club.modes,mode);
    const change = game.mode !== mode || difficulty || (group && game.scores.length !== size) || fixed!==game.fixed;
    if (game.finished || ((change || group) && !hasStarted())) {
      restart(mode, false, nextLevel, size, fixed);
      return;
    }
    $('confirm-title').textContent = difficulty ? '難易度を変更しますか？' : change ? 'ゲームを切り替えますか？' : '最初からやり直しますか？';
    const name = (mode === 'duel' ? '2人対戦' : Darts.modes[mode].name) +
      (mode==='party' && fixed ? '・'+Party.names[fixed] : '') +
      (group ? '・' + size + '人' : '') + '（' + nextLevel.toUpperCase() + '）';
    $('confirm-info').textContent = '今のゲームを終了し、' + name + ' を最初から始めます。自己ベストは残ります。';
    $('start').textContent = change ? '切り替える' : 'やり直す';
    $('start').onclick = () => restart(mode, false, nextLevel, size, fixed);
    showDialog('confirm');
  }

  const descriptions = {
    get quick() { return '3ラウンド、9投の合計点で勝負。' + quickGoal + '点に届いたら、次は自己ベストに挑戦しましょう。'; },
    get party() {
      const s = Darts.challenge(game);
      return (game.fixed ? '同じお題で3ラウンド、各3投です。' : '3つのお題に3投ずつ挑戦。') +
        (multiplayer() ? '合計点が高い人の勝ち。同点なら同順位です。' :
        Party.goals[level] + '点以上でクリアです。') +
        '今回のお題は「' + s.name + '」。' + PartyView.info(s).help +
        (s.multiplier === 2 ? '今は最終ラウンドなので、ここに書いた獲得点が2倍になります。' : '最終ラウンドは獲得点が2倍です。');
    },
    duel: 'この端末を交代で使います。3投ずつ交互に投げて、9投の合計が高い方の勝ち。同点なら1人1投ずつ延長します。',
    count: '1ラウンド3投、全8ラウンドの合計点を競います。',
  };

  $('restart').onclick = () => confirmGame(game.mode);
  $('versus').onclick = () => confirmGame(versus() ? 'quick' : 'duel');
  for (const [kind,name] of Object.entries(Party.names)) {
    $('card-select').add(new Option(name,kind));
  }
  function setupParty(card = game.fixed) {
    let size = partySize;
    const picker=$('card-select');
    picker.value=Object.hasOwn(Party.names,card) ? card : '';
    function showCard() {
      const kind=picker.value;
      const icons=kind?[kind,kind,kind]:['mine','treasure','hop'];
      document.querySelectorAll('.mini-card use').forEach((el,i)=>el.setAttribute('href','#'+icons[i]));
      $('party-rules').innerHTML=(kind ? PartyView.brief[kind] : Object.keys(Party.names).length+'種類のお題から、毎回3つを抽選。')+
        '<br>3投 × 3ラウンド、<em>最後は得点2倍！</em>';
      $('party-start').innerHTML=ClubView.icon(kind||'dice')+(kind?'このお題で開始':'シャッフルして開始');
    }
    picker.onchange=showCard;
    showCard();
    function select(n) {
      size = n;
      for (const b of $('players').children) b.setAttribute('aria-pressed', Number(b.dataset.size) === n);
      $('party-info').textContent = size === 1 ? level.toUpperCase() + '　' + Party.goals[level] + '点でクリア' :
        '同じ端末で3投ごとに交代。全員に同じお題です。';
    }
    for (const b of $('players').children) b.onclick = () => select(Number(b.dataset.size));
    select(size);
    $('party-start').onclick = () => confirmGame('party', level, size, picker.value);
    showDialog('party-setup');
  }
  $('party').onclick = $('party-mode').onclick = () => setupParty();
  function setupClub(mode) {
    let size=clubSize;
    const {name,rounds,goals}=Club.modes[mode];
    $('club-art').querySelector('svg').innerHTML=ClubView.preview(mode);
    $('club-label').textContent=name+'　/　'+rounds+' ROUNDS';
    $('club-title').textContent=ClubView.names[mode];
    function select(n) {
      size=n;
      for(const b of $('club-players').children) b.setAttribute('aria-pressed',Number(b.dataset.count)===n);
      $('club-rule').textContent=ClubView.rule(mode,size===1);
      $('club-info').textContent=size===1 ?
        level.toUpperCase()+'　目標 '+goals[level]+ClubView.unit(mode)+(records[mode]?'　BEST '+records[mode]:'') :
        'スマホ1台で3投ずつ交代。再戦すると先攻も交代。';
      $('club-start').textContent=size+'人で始める';
    }
    for(const b of $('club-players').children) b.onclick=()=>select(Number(b.dataset.count));
    select(size);
    $('club-start').onclick=()=>confirmGame(mode,level,size,'');
    showDialog('club-setup');
  }
  $('help').onclick = () => {
    const {name, start, rounds} = Darts.modes[game.mode];
    $('rule-name').textContent = name + ' のルール';
    $('zone-title').textContent = guided() ? '通常の得点とエリア' : '得点の見方';
    $('rule-text').textContent = challengeMode() ? ClubView.rule(game.mode,!multiplayer()) : descriptions[game.mode] ||
      '1ラウンド3投。' + rounds + 'ラウンド以内に' + start + '点をぴったり0にします。0点を下回るとバーストになり、そのラウンドの得点は無効です。投数が少ないほど好記録です。';
    showDialog('guide');
  };

  for (const button of $('levels').children) {
    const name = button.dataset.level;
    button.onclick = () => name === level ? $('modes').close() : confirmGame(game.mode, name);
  }

  function chooseMode() {
    for (const button of $('levels').children) {
      const name = button.dataset.level;
      button.setAttribute('aria-pressed', name === level);
      const score = bests[name][recordName()];
      const note = button.querySelector('small') ?? document.createElement('small');
      note.textContent = score ? 'BEST ' + score + (countUp() ? '' : ' 投') :
        Darts.modes[game.mode].goals ? '目標 '+Darts.modes[game.mode].goals[name]+ClubView.unit(game.mode) : '';
      note.hidden = !note.textContent;
      button.appendChild(note);
    }
    $('options').replaceChildren();
    $('challenges').replaceChildren();
    $('party-mode').setAttribute('aria-pressed',party());
    const regular={quick:'9投で'+quickGoal+'点を狙う',duel:'2人で9投ずつ',count:'24投の合計点',301:'301点をゼロに',501:'501点をゼロに'};
    for (const mode of [...Object.keys(Club.modes),'quick','duel','count','301','501']) {
      const { name } = Darts.modes[mode];
      const club=Object.hasOwn(Club.modes,mode);
      const choice = document.createElement('button');
      choice.className = 'mode-choice';
      choice.dataset.game=mode;
      if (club) choice.setAttribute('aria-haspopup','dialog');
      const title = document.createElement('b');
      title.textContent = name;
      if (mode === game.mode) {
        choice.classList.add('active');
        choice.setAttribute('aria-current', 'true');
        title.insertAdjacentHTML('beforeend','<svg><use href="#check"/></svg>');
      }
      const detail = document.createElement('span');
      detail.textContent = club ? ClubView.short[mode] : regular[mode];
      choice.append(title, detail);
      if (club) choice.insertAdjacentHTML('afterbegin',ClubView.icon(mode));
      choice.onclick = () => club ? setupClub(mode) :
        mode === game.mode && !game.finished ? $('modes').close() : confirmGame(mode);
      $(club?'challenges':'options').appendChild(choice);
    }
    showDialog('modes');
  }
  $('games').onclick = $('mode').onclick = chooseMode;
  document.querySelectorAll('.back-to-games').forEach(b=>b.onclick=chooseMode);
  $('change').onclick = chooseMode;
  $('again').onclick = () => restart(game.mode, true);

  function dartMap(turns) {
    const map = document.createElement('div');
    map.className = 'dart-map';
    map.setAttribute('role','img');
    map.setAttribute('aria-label','ダーツの着弾位置');
    for (const {darts} of turns) {
      for (const dart of darts) {
        const dot = document.createElement('i');
        const scale = Math.min(1, edge / Math.hypot(dart.x,dart.y));
        place(dot, dart.x * scale, dart.y * scale);
        if (!dart.points) dot.classList.add('miss');
        map.appendChild(dot);
      }
    }
    return map;
  }

  function showResult() {
    const quick = game.mode === 'quick';
    const success = countUp() || game.score === 0;
    const stats = Darts.stats(game);
    const turns = Darts.turnHistory(game);
    const summary = $('summary');
    const history = $('history');
    summary.replaceChildren();
    history.replaceChildren();
    $('stats').replaceChildren();
    $('result').classList.toggle('duel', versus());
    $('result').classList.toggle('party-result', party());
    $('result').classList.toggle('club-result', challengeMode());
    $('result-mode').textContent = Darts.modes[game.mode].name + ' ・ ' + level.toUpperCase();
    $('new-best').hidden = !newBest;
    $('result-figure').hidden = multiplayer();
    $('stats').hidden = multiplayer() || party();
    if (challengeMode()) {
      finish(ClubView.result(game,level));
      return;
    }
    if (party()) {
      PartyView.result(game, level);
      const won = multiplayer() ? new Set(game.scores).size>1 : game.score>=Party.goals[level];
      finish(won);
      return;
    }
    if (versus()) {
      const winner = game.scores[0] > game.scores[1] ? 0 : 1;
      $('result-title').textContent = (winner + 1) + 'P の勝ち！';
      for (const player of [0,1]) {
        const col = document.createElement('div');
        const label = document.createElement('b');
        const points = document.createElement('strong');
        label.textContent = (player + 1) + 'P';
        points.textContent = game.scores[player];
        col.append(label,points,dartMap(turns.filter(t => t.player === player)));
        summary.appendChild(col);
      }
    } else {
      $('result-title').textContent = quick
        ? (game.score === 540 ? 'パーフェクト！' : game.score >= target ? '目標達成！' : target + '点まであと' + (target - game.score) + '点')
        : countUp() ? 'ゲーム終了' : success ? 'クリア！' : 'ゲーム終了・残り点数';
      $('result-figure').textContent = countUp() ? game.score : success ? stats.count : game.score;
      const unit = document.createElement('small');
      unit.textContent = countUp() ? 'PTS' : success ? '投' : '点';
      $('result-figure').appendChild(unit);
      if (quick) summary.appendChild(dartMap(turns));
      for (const [label,value] of [['1投平均', stats.average], ['ブル回数', stats.bulls], ['最高ラウンド', stats.highest]]) {
        const group = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        group.append(dt, dd);
        $('stats').appendChild(group);
      }
    }
    const columns = Math.min(Darts.roundNumber(game), versus() ? 3 : countUp() ? 4 : 5);
    history.style.gridTemplateColumns = 'repeat(' + columns + ',1fr)';
    for (let index = 0; index < turns.length; index += game.scores.length) {
      const cell = document.createElement('div');
      const title = document.createElement('span');
      const round = index / game.scores.length + 1;
      title.textContent = versus() && round > 3 ? '延長 ' + (round-3) : 'R' + round;
      const turn = turns[index];
      const points = versus()
        ? turns.slice(index,index+2).sort((a,b) => a.player-b.player).map(t=>t.points).join('  –  ')
        : turn.bust ? 'BUST' : turn.points;
      cell.append(title, points);
      history.appendChild(cell);
    }
    finish(quick ? game.score >= target : versus() || (countUp() ? newBest : success));
  }

  function finish(won) {
    showDialog('result');
    effects.finish(won);
    if (won) playClip('crowd',.68);
  }

  updateSoundButton();
  startTurn(true);
  const params=new URLSearchParams(location.search);
  const entry=params.get('mode') || location.hash.slice(1);
  if (entry==='party') setupParty(params.get('card'));
  else if (entry==='games') chooseMode();
  else if (Object.hasOwn(Club.modes,entry)) setupClub(entry);
  else if (Object.hasOwn(Darts.modes,entry) && entry!=='quick') restart(entry);
})();
