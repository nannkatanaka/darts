const drawScore = (el, score) => {
  // Irregular strokes and a second light pass, like the marks on a pub slate.
  const digits = [
    'M32 8C18 -2 6 16 5 38S13 70 25 64Q39 56 39 28Q39 8 28 6',
    'M7 19L24 5Q22 30 19 65M6 66L33 65',
    'M6 20C13 0 39 0 38 16C37 29 15 48 4 65Q21 63 39 64',
    'M7 9Q25 3 39 6L17 33Q35 26 38 41C42 60 16 74 4 59',
    'M29 5 3 44 41 41M32 22Q30 41 29 66',
    'M40 6 12 8 6 35Q31 20 37 39C43 60 16 75 4 57',
    'M34 7C12 5 2 43 6 56C13 74 37 65 38 44Q37 20 8 39',
    'M6 8 41 5Q20 36 12 66M12 34 31 32',
    'M22 32C-8 16 17 -1 32 7S34 27 21 32C9 37 0 49 6 60S32 67 37 53Q42 40 20 31',
    'M35 32C27 46 3 42 6 22C10 0 40 -1 37 23Q35 51 14 66',
  ];
  const text = String(score);
  const width = text.length*49;
  const strokes = Array.from(text, (digit, i) => {
    const offset = i*49+2;
    return `<g transform="translate(${offset} ${i%2 ? 1 : 0}) rotate(${i%2 ? 1 : -1} 24 35)">
      <path stroke-width="5.2" opacity=".84" d="${digits[digit]}"/>
      <path stroke-width="1.1" opacity=".5" transform="translate(1.9 -.4)" d="${digits[digit]}"/>
      <path stroke-width=".9" opacity=".7" transform="translate(-1.9 1)" d="${digits[digit]}"/>
    </g>`;
  });
  el.innerHTML = `${text}<svg aria-hidden="true" viewBox="0 -2 ${width} 76" class="chalk-number">${strokes.join('')}</svg>`;
};
