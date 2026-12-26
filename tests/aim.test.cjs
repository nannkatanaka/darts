const {test} = require('node:test');
const assert = require('node:assert/strict');
const Aim = require('../aim.js');
const Darts = require('../rules.js');

const near = (obtained, expected, tolerance=1e-6) =>
  assert.ok(Math.abs(obtained-expected) <= tolerance, obtained + ' != ' + expected);
const levels = ['normal','hard','expert'];
function stroke(dx,dy,ms,steps=14,x=0,y=150,start=0) {
  const samples=[];
  for(let i=0;i<=steps;i++) {
    const u=i/steps;
    Aim.add(samples,{x:x+dx*u,y:y+dy*u,t:start+ms*u});
  }
  return samples;
}
function toss(samples,level='hard',delay=0) {
  return Aim.flick(samples,samples.at(-1).t+delay,level);
}
const points = hit => Darts.scoreAt(hit.x,hit.y).points;

test('the same upward distance goes low, bull, high, or out depending on flick speed', () => {
  const [weak,bull,strong,miss] = [220,135,75,40].map(ms=>toss(stroke(0,-107,ms)));
  assert.deepEqual([weak,bull,strong,miss].map(points),[3,50,60,0]);
  assert.ok(weak.y>bull.y && bull.y>strong.y && strong.y>miss.y);
  assert.ok(weak.duration>bull.duration && bull.duration>strong.duration);
  assert.ok(weak.power<bull.power && bull.power<strong.power);
});

test('flick angle sets the side, while equal speed gives equal power and height', () => {
  for(const level of levels) {
    for(const radians of [.04,.15,.34]) {
      const speed = Aim.centreSpeed;
      const [left,right] = [-1,1].map(sign=>toss(stroke(
        125*sign*speed*Math.sin(radians),-125*speed*Math.cos(radians),125
      ),level));
      near(left.y,0);near(right.y,0);near(left.power,50);near(left.x,-right.x);
      near(left.angle,-radians*180/Math.PI);
      assert.ok(left.x<0 && right.x>0);
    }
  }
});

test('the same stroke works from the dart, the board and the space beneath it', () => {
  const first = toss(stroke(-19,-108,127));
  for (const [x,y,t] of [[0,0,700],[234,196,1234],[-104,260,81233]]) {
    const hit = toss(stroke(-19,-108,127,11,x,y,t));
    near(hit.x,first.x);near(hit.y,first.y);near(hit.power,first.power);
  }
});

test('equivalent velocities give the same result at low and high event rates', () => {
  const first=toss(stroke(26,-156,180));
  for (const count of [1,2,3,9,12,20,40,120]) {
    const second=toss(stroke(26,-156,180,count));
    near(second.x,first.x);near(second.y,first.y);
  }
  const times=[0,49,78,92,115,155,162,167,168,170,175,176,180];
  const actual=toss(times.map(t=>({x:26*t/180,y:-156*t/180,t})));
  near(actual.x,first.x);near(actual.y,first.y);
});

test('waiting before a flick or drawing back first does not dilute the forward stroke', () => {
  const first=stroke(-11,-72,70,8,48,120,4800);
  const expected=toss(first);
  for (const lead of [
    [{x:48,y:120,t:0}],
    [{x:75,y:85,t:4755},{x:57,y:101,t:4785}],
  ]) {
    const samples=[];
    for (const event of lead.concat(first)) Aim.add(samples,event);
    const hit=toss(samples);
    near(hit.x,expected.x);near(hit.y,expected.y);
  }
});

test('recent movement, not the first position or the total drag length, controls the shot', () => {
  const end=stroke(22,-90,105,12,0,100,180);
  const arc=stroke(-90,-52,160,15,90,152);
  const hit=toss([...arc,...end]);
  near(hit.x,toss(end).x);near(hit.power,toss(end).power);
  assert.ok(hit.angle>0);
});

test('a tap, slow drag, horizontal or downward swipe, late release and reversal are cancelled', () => {
  for(const [x,y,t] of [[0,0,30],[3,-6,8],[0,120,105],[-70,0,130],[104,-23,100],[0,-95,880]]) {
    assert.equal(toss(stroke(x,y,t)),null);
  }
  const up=stroke(0,-124,120);
  assert.ok(toss(up,'hard',30));
  assert.equal(toss(up,'hard',Aim.stopDelay+2),null);
  assert.equal(toss([...up,{x:0,y:57,t:148}]),null);
});

test('duplicate device events do not extend a swipe or produce invalid values', () => {
  const samples=stroke(20,-128,160);
  const current=samples.at(-1);
  Aim.add(samples,{...current,t:230});
  Aim.add(samples,{x:100,y:90,t:150});
  assert.deepEqual(current,samples.at(-1));
  assert.equal(Aim.flick(samples,350,'normal'),null);
  assert.equal(Aim.flick([],0,'normal'),null);
});

test('doubles, triples and bulls can all be reached at each sensitivity', () => {
  const targets=[{x:0,y:0},{x:10,y:0}];
  for(let i=0;i<20;i++) for(const r of [65,102,130,165]){
    targets.push({x:r*Math.sin(i*Math.PI/10),y:-r*Math.cos(i*Math.PI/10)});
  }
  for(const [level,gain,spread] of [['normal',22,200],['hard',30,275],['expert',38,355]]){
    for(const {x,y} of targets){
      const angle=Math.atan2(x,spread);
      const distance=Aim.centreSpeed * 2**(-y/(4*gain)) * 120;
      const hit=toss(stroke(Math.sin(angle)*distance,-Math.cos(angle)*distance,120),level);
      near(hit.x,x);near(hit.y,y);
      assert.deepEqual(Darts.scoreAt(hit.x,hit.y),Darts.scoreAt(x,y));
    }
  }
});

test('the same error has more effect in HARD and then EXPERT', () => {
  const shots=levels.map(level=>toss(stroke(12,-110,100),level));
  for(const property of ['x','y']) {
    assert.ok(Math.abs(shots[0][property])<Math.abs(shots[1][property]));
    assert.ok(Math.abs(shots[1][property])<Math.abs(shots[2][property]));
  }
  assert.deepEqual(Darts.modes.quick.goals,{normal:250,hard:300,expert:360});
});

test('flight begins at the grip, finishes at the scored point and drops more on weaker throws', () => {
  const pose={x:-20,y:35,width:.39,tilt:61};
  const arcs=[];
  for(const p of [12,50,88]){
    const hit=Aim.project('hard',p,7);
    const first=Aim.flight(pose,hit,-25,0);
    const mid=Aim.flight(pose,hit,-25,.5);
    const last=Aim.flight(pose,hit,-25,1);
    near(first.x,pose.x);near(first.y,pose.y);near(first.width,pose.width);
    near(last.x,hit.x);near(last.y,hit.y);near(last.width,.19);near(last.tilt,-25);
    const progress=(mid.x-first.x)/(last.x-first.x);
    arcs.push((1-progress)*first.y + progress*last.y - mid.y);
  }
  assert.ok(arcs[0]>arcs[1] && arcs[1]>arcs[2] && arcs[2]>0);
});

test('keyboard alternative charges once, steering left or right, and never cycles', () => {
  for (const level of levels) {
    assert.equal(Aim.keyboard(level,45,0),null);
    assert.ok(Aim.keyboard(level,540,-12).x<0 && Aim.keyboard(level,540,12).x>0);
    assert.equal(Aim.keyboard(level,12000,0).power,100);
    assert.equal(points(Aim.keyboard(level,12000,0)),0);
  }
  assert.equal(points(Aim.keyboard('hard',635,0)),50);
});
