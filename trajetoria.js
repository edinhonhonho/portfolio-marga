// Rio da trajetória: nasce no ponto mais antigo (embaixo), passa por todos os marcos,
// ganha volume a cada um e termina no mais recente (em cima).
(function () {
  const list = document.querySelector('.river');
  if (!list) return;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  list.prepend(svg);
  const path = (cls, d) => {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d);
    svg.appendChild(p);
  };

  function draw() {
    const items = [...list.querySelectorAll('li')];
    const narrow = window.innerWidth < 640;
    const x = narrow ? 22 : 38, amp = narrow ? 16 : 28;
    // centro de cada marco (o ponto verde fica 12 px abaixo do topo do item), do mais antigo ao atual
    const ys = items.map(li => li.offsetTop + 12).reverse();
    svg.setAttribute('width', x * 2);
    svg.setAttribute('height', list.offsetHeight);
    svg.replaceChildren();

    // eixo: um meandro entre cada par de marcos, alternando o lado
    const pts = [];
    for (let i = 0; i < ys.length - 1; i++) {
      const side = i % 2 ? 1 : -1;
      for (let s = i ? 1 : 0; s <= 40; s++) {
        const t = s / 40;
        const bend = Math.sin(Math.PI * t) * amp * side + Math.sin(3 * Math.PI * t) * amp * 0.18;
        pts.push([x + bend, ys[i] + (ys[i + 1] - ys[i]) * t]);
      }
    }
    const half = i => 0.8 + (narrow ? 4 : 6) * Math.pow(i / (pts.length - 1), 1.1);
    const left = [], right = [];
    pts.forEach(([px, py], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      left.push(`${(px + nx * half(i)).toFixed(1)} ${(py + ny * half(i)).toFixed(1)}`);
      right.push(`${(px - nx * half(i)).toFixed(1)} ${(py - ny * half(i)).toFixed(1)}`);
    });

    // afluentes entrando entre os marcos
    for (let i = 0; i < ys.length - 1; i++) {
      const side = i % 2 ? 1 : -1;
      const j = i * 40 + 22;
      const [px, py] = pts[j];
      const ex = px - side * (narrow ? 14 : 26), ey = py + 44;
      path('tributary', `M${ex} ${ey}C${ex} ${ey - 24} ${px - side * 8} ${py + 14} ${px} ${py}`);
    }
    path('water', `M${left.join('L')}L${right.reverse().join('L')}Z`);
    path('current', `M${pts.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}`);
    for (const li of items) li.style.setProperty('--dot', `${x - 9}px`);
  }

  new ResizeObserver(draw).observe(list);
  if (document.fonts) document.fonts.ready.then(draw);
  draw();
})();
