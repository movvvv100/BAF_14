// 우리 반 피드 실험 · 차트 공통 코드 (발표 화면 screen.html + 결과 대시보드 report.html)
// - drawFlow: 1→5번째 선택 흐름(앨루비얼). 글자 모양은 CSS 클래스 대신 SVG 속성으로 넣어서
//   PNG로 저장할 때도 똑같이 나옵니다.
// - svgToPng: SVG 프레임 → 2배 PNG (SVG → 이미지 → 캔버스)
// d3는 전역(window.d3)을 씁니다.
import { MAXP, TOPIC, TOPIC_KEYS, isNarrowed } from './shared.js';

export const FONT = '-apple-system, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", sans-serif';
export const INK = '#14171a', SUB = '#5f6670', MUTE = '#9aa0a6', LINE = '#e3e6e8';

// 제목 문장용 숫자: 끝낸 사람 수와 "좁혀짐" 수
export function narrowStats(done) { return { n: done.length, nar: done.filter(p => isNarrowed(p.picks)).length }; }

/* ---------- 선택 흐름 ----------
   svg: d3 selection(<svg> 또는 <g>), P: [{id, picks:[{tp}]}], 크기 W×H 안에 그림.
   opts.s = 글자·막대 배율(발표 화면 1, 1600×900 슬라이드 ≈1.6), opts.animate = false면 바로 그림 */
export function drawFlow(svg, P, { W, H, s = 1, animate = true } = {}) {
  const d3 = window.d3;
  const top = 46 * s, bot = 6, left = 2, right = 96 * s, nodeW = 16 * s, pad = 6 * s;
  // 주제 순서: 전체 선택 수가 많은 순 (같으면 기본 순서)
  const tot = {}; P.forEach(p => p.picks.forEach(q => tot[q.tp] = (tot[q.tp] || 0) + 1));
  const order = TOPIC_KEYS.filter(k => tot[k]).sort((a, b) => tot[b] - tot[a] || TOPIC_KEYS.indexOf(a) - TOPIC_KEYS.indexOf(b));
  const rank = Object.fromEntries(order.map((k, i) => [k, i]));
  const cols = d3.range(MAXP).map(r => {
    const who = P.filter(p => p.picks.length > r), c = {};
    who.forEach(p => c[p.picks[r].tp] = (c[p.picks[r].tp] || 0) + 1);
    const same = r ? who.filter(p => p.picks[r].tp === p.picks[r - 1].tp).length : 0;
    return { r, n: who.length, same, nodes: order.filter(k => c[k]).map(k => ({ r, tp: k, n: c[k] })) };
  });
  const innerH = H - top - bot;
  const k = d3.min(cols.filter(c => c.n), c => (innerH - pad * (c.nodes.length - 1)) / c.n) || 1;
  const x = r => left + r * (W - left - right - nodeW) / (MAXP - 1);
  const nodeMap = {};
  cols.forEach(c => { let y = top; c.nodes.forEach(nd => { nd.x = x(c.r); nd.y = y; nd.h = nd.n * k; y += nd.h + pad; nd.so = 0; nd.to = 0; nodeMap[`${c.r}-${nd.tp}`] = nd; }); });
  // 띠: r번째 → r+1번째 주제 조합별 사람 수
  const links = [];
  for (let r = 0; r < MAXP - 1; r++) {
    const m = {};
    P.filter(p => p.picks.length > r + 1).forEach(p => { const key = p.picks[r].tp + '>' + p.picks[r + 1].tp; m[key] = (m[key] || 0) + 1; });
    Object.entries(m).forEach(([key, n]) => { const [a, b] = key.split('>'); links.push({ r, a, b, n, key: `${r}-${key}` }); });
  }
  d3.groups(links, l => `${l.r}-${l.a}`).forEach(([, ls]) => ls.sort((p, q) => rank[p.b] - rank[q.b]).forEach(l => { const n = nodeMap[`${l.r}-${l.a}`]; l.sy = n.y + n.so; n.so += l.n * k; }));
  d3.groups(links, l => `${l.r + 1}-${l.b}`).forEach(([, ls]) => ls.sort((p, q) => rank[p.a] - rank[q.a]).forEach(l => { const t = nodeMap[`${l.r + 1}-${l.b}`]; l.ty = t.y + t.to; t.to += l.n * k; }));
  const path = l => { const x0 = x(l.r) + nodeW, x1 = x(l.r + 1), xm = (x0 + x1) / 2, h = l.n * k;
    return `M${x0},${l.sy}C${xm},${l.sy} ${xm},${l.ty} ${x1},${l.ty}L${x1},${l.ty + h}C${xm},${l.ty + h} ${xm},${l.sy + h} ${x0},${l.sy + h}Z`; };
  const T = animate ? svg.transition().duration(600).ease(d3.easeCubicOut) : null;
  const tr = sel => T ? sel.transition(T) : sel;
  const exit = ex => T ? ex.transition(T).attr('opacity', 0).remove() : ex.remove();

  tr(svg.selectAll('g.links').data([0]).join('g').attr('class', 'links')
    .selectAll('path').data(links, l => l.key).join(
      en => en.append('path').attr('d', path).attr('opacity', 0),
      up => up, exit)
    .attr('fill', l => TOPIC[l.a][1]))
    .attr('d', path).attr('opacity', l => l.a === l.b ? .55 : .16);

  tr(svg.selectAll('g.nodes').data([0]).join('g').attr('class', 'nodes')
    .selectAll('rect').data(Object.values(nodeMap), d => `${d.r}-${d.tp}`).join(
      en => en.append('rect').attr('x', d => d.x).attr('y', d => d.y).attr('height', d => d.h).attr('opacity', 0),
      up => up, exit)
    .attr('width', nodeW).attr('rx', 3 * s).attr('fill', d => TOPIC[d.tp][1]))
    .attr('x', d => d.x).attr('y', d => d.y).attr('height', d => Math.max(1, d.h)).attr('opacity', 1);

  const fs = 13 * s;
  tr(svg.selectAll('g.labels').data([0]).join('g').attr('class', 'labels')
    .selectAll('text').data(Object.values(nodeMap).filter(d => d.h >= fs + 2), d => `${d.r}-${d.tp}`).join(
      en => en.append('text').attr('x', d => d.x + nodeW + 6 * s).attr('y', d => d.y + d.h / 2).attr('opacity', 0),
      up => up, ex => ex.remove())
    .attr('font-family', FONT).attr('font-size', fs).attr('font-weight', 600)
    .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 4 * s).attr('stroke-linejoin', 'round')
    .attr('dy', '.35em').attr('fill', d => d3.color(TOPIC[d.tp][1]).darker(.6))
    .text(d => `${TOPIC[d.tp][0]} ${d.n}`))
    .attr('x', d => d.x + nodeW + 6 * s).attr('y', d => d.y + d.h / 2).attr('opacity', 1);

  const hd = svg.selectAll('g.heads').data([0]).join('g').attr('class', 'heads')
    .selectAll('g').data(cols).join(en => { const g = en.append('g'); g.append('text').attr('class', 'colh'); g.append('text').attr('class', 'cols'); return g; })
    .attr('transform', c => `translate(${x(c.r)},${12 * s})`);
  hd.select('.colh').attr('font-family', FONT).attr('font-size', 15 * s).attr('font-weight', 700).attr('fill', INK)
    .text(c => `${c.r + 1}번째 선택`);
  hd.select('.cols').attr('font-family', FONT).attr('y', 18 * s).attr('font-size', 12 * s).attr('fill', SUB)
    .text(c => !c.n ? '' : c.r ? `같은 주제 또 고름 ${Math.round(100 * c.same / c.n)}%` : `${c.n}명 · 주제 ${c.nodes.length}개`);
  return cols;
}

/* ---------- SVG → PNG ----------
   SVG를 이미지로 그릴 때는 페이지 CSS가 따라가지 않아서, 글자·도형의 계산된 스타일을 속성으로 복사합니다.
   글꼴은 시스템 글꼴(Apple SD Gothic Neo 등)이라 이미지 안에서도 그대로 쓰입니다. */
const STYLE_PROPS = ['font-family', 'font-size', 'font-weight', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'paint-order', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'visibility'];
export function svgMarkup(svgEl, W, H) {
  const clone = svgEl.cloneNode(true);
  const src = [svgEl, ...svgEl.querySelectorAll('*')], dst = [clone, ...clone.querySelectorAll('*')];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el), d = dst[i];
    STYLE_PROPS.forEach(p => { const v = cs.getPropertyValue(p); if (v) d.style.setProperty(p, v); });
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', W); clone.setAttribute('height', H);
  clone.setAttribute('viewBox', `0 0 ${W} ${H}`);
  clone.style.removeProperty('width'); clone.style.removeProperty('height');
  return new XMLSerializer().serializeToString(clone);
}
export async function svgToPng(svgEl, { W = 1600, H = 900, scale = 2 } = {}) {
  await document.fonts?.ready;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup(svgEl, W, H));
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('SVG 이미지를 만들지 못했어요')); img.src = url; });
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
