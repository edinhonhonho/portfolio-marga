// Capa: Porto Alegre, o Delta do Jacuí e o Guaíba. A água desce como partículas sobre uma base
// desenhada uma única vez, o que mantém a animação leve. Sob o cursor aparecem a altimetria
// e a malha hidrográfica completa, parada.
(function () {
  const canvas = document.getElementById('hero-map');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIR = 'assets/data/capa/';

  fetch(DIR + 'capa.json').then(r => r.json()).then(data => {
    const [[s, w], [n, e]] = data.bounds;
    const my = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const mx = lon => (lon * Math.PI) / 180;
    const x0 = mx(w), y1 = my(n), W = mx(e) - x0, H = y1 - my(s);

    let width, height, k, ox, oy, paths, drops = [], desenhaLente = () => {};
    const relevo = new Image();
    // três camadas: mapa parado, partículas e a lente com a malha. A lente se move só por transform,
    // então acompanha o cursor mesmo que a animação da água perca quadros.
    const RAIO = 150;
    const still = document.createElement('canvas');
    still.setAttribute('aria-hidden', 'true');
    const lente = document.createElement('div');
    lente.className = 'lente';
    const malha = document.createElement('canvas');
    lente.append(malha);
    canvas.before(still);
    canvas.after(lente); // por cima das partículas: dentro do círculo a água não se move
    const alvo = { x: 0, y: 0, on: false }, lp = { x: 0, y: 0, s: 0 };
    let quadroLente = 0, antesLente = 0;

    function pintaLente() {
      lente.style.transform = `translate3d(${lp.x - RAIO}px, ${lp.y - RAIO}px, 0)`;
      lente.style.opacity = lp.s; // só aparece em transparência: nada muda de escala
      malha.style.transform = `translate3d(${RAIO - lp.x}px, ${RAIO - lp.y}px, 0)`;
      lente.style.visibility = lp.s > 0.02 ? 'visible' : 'hidden';
    }
    function andaLente(t) {
      const dt = Math.min(0.05, (t - (antesLente || t)) / 1000) || 0.016;
      antesLente = t;
      const a = calm ? 1 : 1 - Math.exp(-dt * 20), b = calm ? 1 : 1 - Math.exp(-dt * 9);
      lp.x += (alvo.x - lp.x) * a;
      lp.y += (alvo.y - lp.y) * a;
      lp.s += ((alvo.on ? 1 : 0) - lp.s) * b;
      pintaLente();
      const parada = Math.abs(alvo.x - lp.x) < 0.3 && Math.abs(alvo.y - lp.y) < 0.3 && Math.abs((alvo.on ? 1 : 0) - lp.s) < 0.005;
      quadroLente = parada ? 0 : requestAnimationFrame(andaLente);
    }
    const moveLente = () => { if (!quadroLente) { antesLente = 0; quadroLente = requestAnimationFrame(andaLente); } };

    const project = coords => {
      const pts = new Float32Array(coords.length * 2);
      coords.forEach(([lon, lat], i) => {
        pts[2 * i] = ox + (mx(lon) - x0) * k;
        pts[2 * i + 1] = oy + (y1 - my(lat)) * k;
      });
      return pts;
    };
    const trace = (target, pts) => {
      target.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) target.lineTo(pts[i], pts[i + 1]);
    };
    const measure = pts => {
      const len = new Float32Array(pts.length / 2);
      for (let i = 1; i < len.length; i++) len[i] = len[i - 1] + Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
      return len;
    };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // cobre a área; em telas estreitas mantém o Guaíba visível
      k = Math.max(width / W, height / H);
      ox = Math.min(0, Math.max(width - W * k, width * (width < 700 ? 0.55 : 0.66) - (mx(-51.24) - x0) * k));
      oy = (height - H * k) / 2;

      still.width = canvas.width;
      still.height = canvas.height;
      const c = still.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);

      const stroke = (list, style, lineWidth) => {
        c.beginPath();
        list.forEach(l => trace(c, project(l)));
        c.strokeStyle = style;
        c.lineWidth = lineWidth;
        c.stroke();
      };
      c.beginPath();
      data.margens.forEach(l => trace(c, project(l)));
      c.fillStyle = 'rgba(46,121,184,.34)';
      c.fill('evenodd');
      c.strokeStyle = 'rgba(150,210,255,.55)';
      c.lineWidth = 1;
      c.stroke();
      stroke(data.curvas.filter(f => !f.m).map(f => f.c), 'rgba(160,230,165,.09)', 0.5);
      stroke(data.curvas.filter(f => f.m).map(f => f.c), 'rgba(160,230,165,.2)', 0.7);
      for (let o = 1; o <= 5; o++) stroke(data.rios.filter(r => r.o === o).map(r => r.c), `rgba(88,170,230,${0.1 + o * 0.07})`, 0.2 + o * o * 0.09);

      // a malha que aparece na lente: todas as ordens, sólidas, do fio de cabeceira ao rio principal
      malha.width = canvas.width;
      malha.height = canvas.height;
      malha.style.width = `${width}px`;
      malha.style.height = `${height}px`;
      const m = malha.getContext('2d');
      desenhaLente = () => {
        m.setTransform(dpr, 0, 0, dpr, 0, 0);
        m.fillStyle = '#0b3a15';
        m.fillRect(0, 0, width, height);
        if (relevo.complete && relevo.naturalWidth) m.drawImage(relevo, ox, oy, W * k, H * k);
        m.lineJoin = m.lineCap = 'round';
        m.beginPath();
        data.margens.forEach(l => trace(m, project(l)));
        m.fillStyle = 'rgba(30,105,170,.75)';
        m.fill('evenodd');
        ['#2b77b0', '#1c6aa6', '#105c99', '#084c85', '#043d70'].forEach((cor, i) => {
          m.beginPath();
          data.rios.filter(r => r.o === i + 1).forEach(r => trace(m, project(r.c)));
          m.strokeStyle = cor;
          m.lineWidth = [0.8, 1.2, 1.9, 2.8, 3.8][i];
          m.stroke();
        });
      };
      desenhaLente();

      // caminhos por onde as partículas correm
      // cada ordem de rio tem sua própria presença: as cabeceiras são fios discretos, os troncos se destacam
      const make = (coords, speed, size, every, tail, alpha) => {
        const pts = project(coords), len = measure(pts);
        return { pts, len, total: len[len.length - 1], speed, size, every, tail, alpha };
      };
      paths = [
        ...data.correntes.map(c2 => make(c2, 14, 1.2, 230, 40, 0.4)),
        ...data.rios.map(r => make(r.c, 5 + r.o * 2.6, [0.6, 0.8, 1.15, 1.7, 2.3][r.o - 1], [95, 100, 120, 130, 140][r.o - 1], 10 + r.o * 7, [0.26, 0.36, 0.52, 0.7, 0.85][r.o - 1])),
      ];
      drops = [];
      paths.forEach(p => {
        const count = Math.max(1, Math.round(p.total / p.every));
        for (let i = 0; i < count; i++) drops.push({ p, d: ((i + Math.random()) / count) * p.total, i: 0 });
      });
      draw(0);
    }

    function at(drop, d) {
      const { len, pts } = drop.p;
      let i = drop.i;
      while (i > 0 && len[i] > d) i--;
      while (i < len.length - 2 && len[i + 1] < d) i++;
      drop.i = i;
      const t = len[i + 1] > len[i] ? Math.min(1, Math.max(0, (d - len[i]) / (len[i + 1] - len[i]))) : 0;
      return [pts[2 * i] + (pts[2 * i + 2] - pts[2 * i]) * t, pts[2 * i + 1] + (pts[2 * i + 3] - pts[2 * i + 1]) * t];
    }

    function draw(dt) {
      ctx.clearRect(0, 0, width, height);

      // cada partícula é um rastro que se apaga; agrupar por espessura e opacidade mantém poucas chamadas
      const batches = new Map();
      for (const drop of drops) {
        const p = drop.p;
        drop.d += p.speed * dt;
        if (drop.d > p.total) { drop.d -= p.total; drop.i = 0; }
        let from = at(drop, drop.d);
        for (let s = 1; s <= 5; s++) {
          const to = at(drop, Math.max(0, drop.d - (s * p.tail) / 5)), key = `${p.size}|${p.alpha}|${s}`;
          if (!batches.has(key)) batches.set(key, { size: p.size, alpha: p.alpha * (1 - (s - 1) / 5), path: new Path2D() });
          const { path } = batches.get(key);
          path.moveTo(from[0], from[1]);
          path.lineTo(to[0], to[1]);
          from = to;
        }
      }
      ctx.lineCap = 'butt';
      for (const { size, alpha, path } of batches.values()) {
        ctx.strokeStyle = `rgba(196,232,255,${alpha.toFixed(3)})`;
        ctx.lineWidth = size;
        ctx.stroke(path);
      }
    }

    let visible = true, frame = 0, last = 0;
    const loop = t => {
      draw(Math.min(0.05, (t - (last || t)) / 1000));
      last = t;
      frame = visible ? requestAnimationFrame(loop) : 0;
    };
    const start = () => { if (!frame && !calm) { last = 0; frame = requestAnimationFrame(loop); } };
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) start(); }).observe(canvas);

    const hero = canvas.parentElement;
    hero.addEventListener('pointermove', ev => {
      if (ev.pointerType === 'touch') return;
      const r = canvas.getBoundingClientRect();
      alvo.x = ev.clientX - r.left;
      alvo.y = ev.clientY - r.top;
      if (lp.s < 0.02) { lp.x = alvo.x; lp.y = alvo.y; } // nasce sob o cursor
      alvo.on = true;
      moveLente();
    }, { passive: true });
    hero.addEventListener('pointerleave', () => { alvo.on = false; moveLente(); });
    relevo.onload = () => desenhaLente();
    relevo.src = DIR + 'relevo.webp';

    let timer;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(resize, 150); });
    resize();
    pintaLente();
  });
})();
