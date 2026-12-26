// Render the static board once. The game itself has no runtime dependencies.
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const fs = require('node:fs');
const path = require('node:path');
const { board } = require('../rules.js');

const assets = path.join(__dirname, '../assets');
GlobalFonts.registerFromPath(path.join(assets, 'fonts/barlow.woff2'), 'Numbers');
const { edge, double, triple, bull, numbers } = board;
const scale = 5;
const size = 2 * scale * edge;
const canvas = createCanvas(size, size);
const ctx = canvas.getContext('2d');
const pixels = ctx.createImageData(size, size);
const tau = Math.PI * 2;
let seed = 74325;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x100000000;
}

// Bilinear value noise in several sizes gives the bristle fibres a mottled finish.
const grid = Float32Array.from({ length: 512 * 512 }, () => random() - 0.5);
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  const a = (i & 511), b = ((i + 1) & 511), c = (j & 511) * 512, d = ((j + 1) & 511) * 512;
  return (grid[a+c]*(1-u) + grid[b+c]*u)*(1-v) + (grid[a+d]*(1-u) + grid[b+d]*u)*v;
}

const black = [30, 29, 27], ivory = [238, 218, 176];
const red = [210, 35, 41], green = [3, 132, 84];
const surround = [24, 23, 22];
const rings = [...bull, ...triple, ...double];
const exp = Math.exp;
const sq = x => x * x;

// Spun steel trim. The light sources above and to either side reflect off the chamfers.
const rim = [
  // radius, ambient, reflected light, brass tint
  [201.1,12,0,0], [201.6,14,3,0], [202.1,56,126,0.45], [202.6,106,138,0.7],
  [203.0,38,38,0.6], [203.6,8,3,0], [204.1,20,40,0.1], [204.8,20,26,0.1],
  [205.2,24,20,0], [208.8,20,25,0], [209.4,12,12,0], [209.7,10,3,0],
  [210.2,60,195,0.5], [210.7,102,152,0.55], [211.5,28,87,0.35],
  [212,12,38,0.2], [213.5,9,20,0.2], [214,6,12,0.2],
];

function paint(px, py, i) {
  const x = (px+0.5)/scale - edge, y = (py+0.5)/scale - edge;
  const r = Math.sqrt(x*x + y*y);
  if (r > edge) return;
  const theta = Math.atan2(x, -y);
  const grain = random()+random()-1;
  let R, G, B;
  if (r > rim[0][0]) {
    let j = 1;
    while (r > rim[j][0]) j++;
    const a = rim[j-1], b = rim[j];
    const blend = (r - a[0])/(b[0] - a[0]);
    const at = k => a[k] + (b[k] - a[k]) * blend;
    const reflection = 0.18 + 0.12*Math.cos(theta*7) + exp(-sq(theta*2)) +
      0.8*exp(-sq((Math.abs(theta)-1.28)*7)) + 0.52*exp(-sq((theta+2.55)*5));
    const light = at(1) + at(2)*reflection + grain*14 + 2*Math.sin(r*16);
    R = light * (1 + 0.28*at(3));
    G = light * (0.99 - 0.04*at(3));
    B = light * (0.97 - 0.53*at(3));
  } else {
    const sector = Math.round(theta*20/tau);
    const delta = theta - sector*tau/20;
    const odd = sector % 2 !== 0;
    const numberRing = r > double[1];
    const band = (r >= triple[0] && r <= triple[1]) || r >= double[0];
    const color = numberRing ? surround : r <= bull[0] ? red : r <= bull[1] ? green :
      band ? (odd ? green : red) : (odd ? ivory : black);
    const light = 0.99 - 0.105*y/edge - 0.07*sq(r/edge) + 0.055*exp(-sq((y+65)/65));
    const rough = noise(x*0.54,y*0.54)*0.7 + noise(x*1.75,y*1.75)*0.78 + noise(x/7,y/7)*0.48;
    const fibre = noise(x*2.5+y*0.5,y*0.82)*24 + grain*43;
    const dark = color === black || numberRing;
    const flecks = (rough*25 + fibre)*(dark ? 0.60 : 1.30) - (random()<0.027 ? random()*(dark ? 28 : 112) : 0);
    let shadow = 1;
    if (numberRing) shadow *= 1-0.65*exp(-(201.1-r)*0.55)-0.38*exp(-(r-double[1])*0.6);

    // Raised wire spider. Shade the wire profile and the small recess below it separately.
    let wire = 0, closest = Infinity, normalY = 0, width = 0;
    for (const radius of rings) {
      const distance = r-radius;
      if (Math.abs(distance) < Math.abs(closest)) {
        closest = distance;
        normalY = y/r;
        width = radius <= bull[1] ? 0.69 : 0.60;
      }
    }
    if (r > bull[1] && r < double[1]) {
      const d = Math.sin(Math.PI/20 - Math.abs(delta))*r;
      if (d < Math.abs(closest)) {
        closest = d;
        normalY = Math.sin(theta - delta - Math.sign(delta)*Math.PI/20) * Math.sign(delta);
        width = 0.53;
      }
    }
    if (Math.abs(closest)<4) {
      const p = closest / width;
      shadow *= (1 - 0.50*exp(-sq(p/1.9))) * (1 - 0.32*exp(-sq((closest - normalY*0.85)/1.15)));
      if (Math.abs(p) <= 1) {
        wire = 85 + 93*(1-sq(p)) - normalY*p*100 + 101*exp(-sq((p+normalY*0.37)*4))
          + 26*Math.cos(theta*6)+grain*28;
      }
    }
    const sheen = 7*exp(-sq((y+171)/66)) + 8*exp(-sq((x-112)/74) -sq((y+143)/60));
    R = wire || (color[0]*light + flecks + sheen)*shadow;
    G = wire ? wire*0.96 : (color[1]*light + flecks + sheen*0.91)*shadow;
    B = wire ? wire*0.85 : (color[2]*light + flecks + sheen*0.85)*shadow;
  }
  const data = pixels.data;
  data[i] = R; data[i+1] = G; data[i+2] = B;
  data[i+3] = Math.min(1,(edge-r)*scale)*255;
}

for (let y=0; y<size; y++) {
  for (let x=0; x<size; x++) paint(x,y,(y*size+x)*4);
}
ctx.putImageData(pixels,0,0);
ctx.translate(size/2,size/2);
ctx.scale(scale,scale);

// Raised cream numerals, left upright all the way around for easy reading.
ctx.font = '24px Numbers';
ctx.textAlign = 'center';
numbers.forEach((number, index) => {
  const theta = index * tau / 20;
  const x = Math.sin(theta)*186, y = -Math.cos(theta)*186;
  const text = String(number);
  const m = ctx.measureText(text);
  const baseline = y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 7;
  ctx.fillStyle = '#746757';
  ctx.fillText(text, x, baseline+0.65);
  ctx.shadowColor = 'transparent';
  const enamel = ctx.createLinearGradient(x,y-9,x,y+9);
  enamel.addColorStop(0,'#fffef7');
  enamel.addColorStop(0.68,'#f6f1e2');
  enamel.addColorStop(1,'#e1d8c0');
  ctx.fillStyle = enamel;
  ctx.fillText(text, x, baseline);
});

// Recessed fastening screws.
for (let i=0; i<8; i++) {
  const angle = tau*(i+0.5)/8;
  ctx.save();
  ctx.translate(207*Math.sin(angle),-207*Math.cos(angle));
  const metal = ctx.createLinearGradient(0,-1.6,0,1.6);
  ['#fff0c7','#816541','#453721','#c5a578'].forEach((v,k)=>metal.addColorStop(k/3,v));
  ctx.fillStyle=metal;
  ctx.strokeStyle='#0f0c09';
  ctx.lineWidth=0.36;
  ctx.beginPath();
  ctx.arc(0,0,1.6,0,tau);
  ctx.fill();
  ctx.stroke();
  ctx.rotate(random()*tau);
  ctx.fillStyle='#14100e';
  ctx.fillRect(-1.08,-0.19,2.16,0.38);
  ctx.restore();
}
fs.writeFileSync(path.join(assets, 'board.webp'), canvas.toBuffer('image/webp', 94));
