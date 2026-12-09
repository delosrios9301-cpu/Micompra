// Transparent, brand-neutral illustrations. Only this fixed catalog is rendered.
function svg(body) {
  return 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>'
  );
}

function foodPouch(color, strands) {
  return svg('<path fill="'+color+'" stroke="#573A31" stroke-width="1.4" d="m18 5 29 1-2 6 2 41 2 6H16l2-7 1-40Z"/><path fill="#FFF4D7" d="M21 25h23l1 25H20Z"/><path stroke="#F9D3AB" stroke-width="1.6" d="M21 9h23M20 55h25"/><path fill="#FFF5DE" d="M24 15h18v5H24z"/><g fill="none" stroke="#BA7C21" stroke-width="2">'+strands+'</g>');
}

const pasta = foodPouch('#AD463D','<path d="M25 33q14-8 15 2t-15 1q-6-5 8-5t6 12q-11 7-15 0t15-4m-8-10q-10 13 1 18"/>');
const fettuccine = foodPouch('#235D54','<path stroke-width="2.6" d="M25 30v16m5-17v17m5-16v17m5-17v16"/>');
const spaghetti = foodPouch('#A34533','<path stroke-width="1.2" d="M24 29v17m3-16v16m3-17v17m3-16v18m3-20v18m3-17v16m3-17v18"/>');
const toothpaste = svg('<g transform="rotate(24 32 32)"><defs><linearGradient id="tube"><stop stop-color="#C3E6E8"/><stop offset=".4" stop-color="#FFF"/><stop offset="1" stop-color="#A1CDD1"/></linearGradient></defs><path fill="#2B6283" d="M25 50h14v9H25z"/><path stroke="#80ABC2" d="M27 52v5m3-5v5m4-5v5m3-5v5"/><path fill="url(#tube)" stroke="#305D6C" stroke-width="1.2" d="M18 7h28l-3 32q0 7-5 10H26q-5-3-5-10Z"/><path fill="#207896" d="M20 13h25l-1 10q-9 8-23 5Z"/><path fill="#fff" d="m32 16 2 4 5 1-5 1-1 4-2-4-4-1 4-1Z"/><path stroke="#224C64" d="M27 36h10m-8 4h6M20 9h24"/></g>');
const jar = (lid, glass, label, mark) => svg('<path fill="'+glass+'" stroke="#5F4638" stroke-width="1.4" d="M21 18h22v5q6 3 6 10v21q0 5-5 5H20q-5 0-5-5V33q0-7 6-10Z"/><path fill="'+lid+'" d="M20 12h24q3 0 3 3v6H17v-6q0-3 3-3Z"/><path fill="'+label+'" d="M16 34h32v17H16Z"/><path stroke="#FFF" opacity=".5" stroke-width="2" d="M20 27q-2 3-2 6m2 19v2"/>'+mark);
const bottle = (cap, body, band, mark) => svg('<path fill="'+body+'" stroke="#425955" stroke-width="1.4" d="M26 13h12v9q0 3 7 8 3 3 3 8v16q0 5-5 5H21q-5 0-5-5V38q0-5 3-8 7-5 7-8Z"/><path fill="'+cap+'" d="M24 8h16v8H24Z"/><path fill="'+band+'" d="M17 38h30v13H17Z"/><path stroke="#fff" opacity=".5" d="M26 24q-2 5-6 8m-1 23h4"/>'+mark);

export const typeCutouts = Object.freeze({
  pasta, fettuccine, spaghetti, toothpaste,
  'tomato-paste': jar('#7A4638', '#AE4B36', '#FFF1D6', '<circle cx="32" cy="43" r="4" fill="#C64B37"/><path stroke="#607447" d="m29 39 3 2 3-2"/>'),
  oil: bottle('#665B2C','#E4BC47','#FFF1CA','<path fill="#997232" d="M32 40q7 7 0 9-7-2 0-9Z"/>'),
  shampoo: bottle('#533864','#A187B7','#ECE3F6','<path fill="#7F5892" d="M31 40q8 1 7 5t-8 3q-5-5 1-8Z"/>'),
  bleach: bottle('#345C8D','#D3E5EF','#456E9F','<path stroke="#fff" stroke-width="2" d="m27 45 3 3 7-7"/>'),
  coffee: foodPouch('#654331','<ellipse cx="33" cy="38" rx="6" ry="8"/><path d="M35 31q-6 5-4 14"/>'),
  flour: foodPouch('#51778B','<path d="M28 44q1-7 10-13m-9 8-4-4m9 2v-5m-6 9h9"/>'),
});
