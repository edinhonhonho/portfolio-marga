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
    const half = i => 1 + (wide ? 8 : 5) * Math.pow(i / n, 1.25);
    const offset = (side, extra) => axis.map(([x, y], i) => {
      const a = axis[Math.max(0, i - 1)], b = axis[Math.min(n, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const d = side * (half(i) + extra);
      return [x - ((b[1] - a[1]) / len) * d, y + ((b[0] - a[0]) / len) * d];
    });

    const grad = add('linearGradient', { id: 'agua', gradientUnits: 'userSpaceOnUse', x1: marks[0][0], y1: marks[0][1], x2: marks.at(-1)[0], y2: marks.at(-1)[1] }, add('defs', {}));
    add('stop', { offset: 0, 'stop-color': '#8cc3ea' }, grad);
    add('stop', { offset: 1, 'stop-color': '#1b5f96' }, grad);

    add('path', { class: 'plain', d: line(axis), 'stroke-width': wide ? 46 : 26 });
    for (const extra of [6, 12]) {
      add('path', { class: 'bank', d: line(offset(1, extra)) });
      add('path', { class: 'bank', d: line(offset(-1, extra)) });
    }
    // afluentes ramificados, entrando no sentido da corrente
    [0.14, 0.36, 0.63, 0.86].forEach((f, k) => {
      const i = Math.round(f * n), [x, y] = axis[i], side = k % 2 ? 1 : -1, L = wide ? 1 : 0.45;
      const at = (along, across) => (wide ? [x - along * L, y + across * side * L] : [x + across * side * L, y - along * L]);
      const [s, c, m, p] = [at(64, 62), at(44, 36), at(12, 26), [x, y]];
      add('path', { class: 'tributary', 'stroke-width': 1.6, d: `M${s}C${c} ${m} ${p}` });
      add('path', { class: 'tributary', 'stroke-width': 0.9, d: `M${at(30, 68)}Q${at(32, 46)} ${at(33, 36)}` });
      add('path', { class: 'tributary', 'stroke-width': 0.9, d: `M${at(78, 36)}Q${at(60, 40)} ${at(47, 44)}` });
    });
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
