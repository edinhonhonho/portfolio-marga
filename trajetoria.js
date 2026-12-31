// Rio da trajetória: nasce no primeiro marco, passa por todos, ganha volume e termina no último.
// Em telas largas corre da esquerda para a direita; no celular, de cima para baixo.
(function () {
  const list = document.querySelector('.river');
  if (!list) return;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  list.prepend(svg);
  const add = (tag, attrs, parent = svg) => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  };
  const line = pts => 'M' + pts.map(p => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L');

  function draw() {
    const items = [...list.querySelectorAll('li')];
    const wide = window.innerWidth > 900;
    // marcos: centro de cada coluna (largo) ou topo de cada item (celular)
    const marks = items.map((li, i) => {
      if (!wide) return [30, li.offsetTop + 12];
      const above = i % 2 === 0;
      const mid = items[1].offsetTop - 105;
      return [li.offsetLeft + li.offsetWidth / 2, mid + (above ? -30 : 30)];
    });
    svg.setAttribute('width', list.offsetWidth);
    svg.setAttribute('height', list.offsetHeight);
    svg.replaceChildren();

    // eixo: curva suave entre os marcos, com meandros que se anulam em cada ponta
    const axis = [];
    for (let i = 0; i < marks.length - 1; i++) {
      const [a, b] = [marks[i], marks[i + 1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      const amp = (wide ? 24 : 12) * (i % 2 ? -1 : 1);
      for (let s = i ? 1 : 0; s <= 60; s++) {
        const t = s / 60, e = (1 - Math.cos(Math.PI * t)) / 2;
        const bend = Math.sin(Math.PI * t) ** 2 * amp * Math.sin(2 * Math.PI * t * 1.0 + 0.6 * i);
        const x = wide ? a[0] + (b[0] - a[0]) * t : a[0] + nx * bend;
        const y = wide ? a[1] + (b[1] - a[1]) * e + bend : a[1] + (b[1] - a[1]) * t;
        axis.push([x, y]);
      }
    }
    const n = axis.length - 1;
    const half = i => 0.6 + (wide ? 2.4 : 2) * (i / n);
    const offset = (side, extra) => axis.map(([x, y], i) => {
      const a = axis[Math.max(0, i - 1)], b = axis[Math.min(n, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d = side * (half(i) + extra);
      return [x - ((b[1] - a[1]) / len) * d, y + ((b[0] - a[0]) / len) * d];
    });

    const grad = add('linearGradient', { id: 'agua', gradientUnits: 'userSpaceOnUse', x1: marks[0][0], y1: marks[0][1], x2: marks.at(-1)[0], y2: marks.at(-1)[1] }, add('defs', {}));
    add('stop', { offset: 0, 'stop-color': '#8cc3ea' }, grad);
    add('stop', { offset: 1, 'stop-color': '#1b5f96' }, grad);

    // afluentes: curvas sinuosas que afinam na nascente e chegam quase paralelas ao rio
    const bezier = ([a, b, c, d], t) => [0, 1].map(k => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k]);
    const stream = (ctrl, width, wiggle) => {
      const pts = [];
      for (let s = 0; s <= 40; s++) {
        const u = s / 40, p = bezier(ctrl, u), q = bezier(ctrl, Math.min(1, u + 0.01)), r = bezier(ctrl, Math.max(0, u - 0.01));
        const len = Math.hypot(q[0] - r[0], q[1] - r[1]) || 1, nx = -(q[1] - r[1]) / len, ny = (q[0] - r[0]) / len;
        const w = wiggle * Math.sin(u * Math.PI * 5) * Math.sin(u * Math.PI);
        pts.push({ x: p[0] + nx * w, y: p[1] + ny * w, nx, ny, h: 0.15 + width * u });
      }
      const edge = side => pts.map(p => [p.x + p.nx * p.h * side, p.y + p.ny * p.h * side]);
      add('path', { class: 'tributary', d: `${line(edge(1))}L${line(edge(-1).reverse()).slice(1)}Z` });
      return pts;
    };
    // cada afluente tem posição, lado, tamanho, meandro e ramificação próprios
    const afluentes = [
      { f: 0.08, lado: -1, comp: 55, abre: 30, meandro: 1.6, ramos: [] },
      { f: 0.19, lado: 1, comp: 96, abre: 58, meandro: 3.4, ramos: [[0.35, -1, 20], [0.55, 1, 30], [0.75, -1, 14]] },
      { f: 0.36, lado: 1, comp: 44, abre: 40, meandro: 1, ramos: [[0.5, 1, 18]] },
      { f: 0.55, lado: -1, comp: 110, abre: 40, meandro: 4.4, ramos: [[0.4, 1, 24], [0.68, -1, 20]] },
      { f: 0.68, lado: 1, comp: 34, abre: 26, meandro: 0.8, ramos: [] },
      { f: 0.83, lado: 1, comp: 78, abre: 66, meandro: 2.4, ramos: [[0.3, 1, 30], [0.6, -1, 22]] },
      { f: 0.93, lado: -1, comp: 62, abre: 46, meandro: 2, ramos: [[0.55, -1, 24]] },
    ];
    for (const q of afluentes) {
      const i = Math.round(q.f * n), [x, y] = axis[i];
      const a = axis[Math.max(0, i - 6)], b = axis[Math.min(n, i + 6)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len;
      const L = wide ? 1 : 0.34;
      const at = (back, out) => [x - tx * back * L - ty * out * q.lado * L, y - ty * back * L + tx * out * q.lado * L];
      const main = stream([at(q.comp, q.abre), at(q.comp * 0.62, q.abre * 0.9), at(q.comp * 0.45, 4), [x, y]], half(i) * 0.6, q.meandro * L);
      for (const [onde, sentido, tam] of q.ramos) {
        const j = main[Math.round(onde * 40)], s = tam * L;
        const de = [j.x - tx * s * 0.8 + j.nx * s * sentido, j.y - ty * s * 0.8 + j.ny * s * sentido];
        stream([de, [de[0] + tx * s * 0.6, de[1] + ty * s * 0.6], [j.x - tx * s * 0.4, j.y - ty * s * 0.4], [j.x, j.y]], j.h * 0.55, q.meandro * L * 0.5);
      }
    }
    add('path', { class: 'water', fill: 'url(#agua)', d: `${line(offset(1, 0))}L${line(offset(-1, 0).reverse()).slice(1)}Z` });
    add('path', { class: 'current', d: line(axis) });

    items.forEach((li, i) => {
      const [x, y] = marks[i];
      if (wide) {
        const above = i % 2 === 0;
        add('line', { class: 'leader', x1: x, x2: x, y1: y, y2: above ? li.offsetTop + li.offsetHeight + 6 : li.offsetTop - 6 });
      }
      add('circle', { class: 'station', cx: x, cy: y, r: 9 });
      add('circle', { class: 'station-core', cx: x, cy: y, r: 3.5 });
    });
  }

  new ResizeObserver(draw).observe(list);
  if (document.fonts) document.fonts.ready.then(draw);
  draw();
})();
