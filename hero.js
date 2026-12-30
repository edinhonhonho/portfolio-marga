// Capa: curvas de nível e drenagem da bacia do Macaé. Sob o cursor aparece a hipsometria.
(function () {
  const canvas = document.getElementById('hero-map');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DIR = 'assets/data/macae/';

  const relief = new Image();
  relief.src = DIR + 'relevo.webp';

  Promise.all(['meta', 'curvas', 'drenagem'].map(f => fetch(`${DIR}${f}.json`).then(r => r.json()))).then(([meta, curves, rivers]) => {
    const [[s, w], [n, e]] = meta.bounds;
    const my = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    const mx = lon => (lon * Math.PI) / 180;
    const x0 = mx(w), y1 = my(n), W = mx(e) - x0, H = y1 - my(s);

    let width, height, k, ox, oy, still, streams;
    const pointer = { x: 0, y: 0, r: 0, on: false };

    const trace = (path, coords) => coords.forEach(([lon, lat], i) => {
      const x = ox + (mx(lon) - x0) * k, y = oy + (y1 - my(lat)) * k;
      i ? path.lineTo(x, y) : path.moveTo(x, y);
    });

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // cobre a área, como background-size: cover
      k = Math.max(width / W, height / H);
      ox = (width - W * k) / 2;
      oy = (height - H * k) / 2;

      still = document.createElement('canvas');
      still.width = canvas.width;
      still.height = canvas.height;
      const c = still.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const major of [false, true]) {
        const p = new Path2D();
        curves.features.filter(f => f.properties.m === major).forEach(f => trace(p, f.geometry.coordinates));
        c.strokeStyle = major ? 'rgba(160,230,165,.5)' : 'rgba(160,230,165,.2)';
        c.lineWidth = major ? 1 : 0.6;
        c.stroke(p);
      }
      streams = [1, 2, 3, 4, 5].map(o => {
        const p = new Path2D();
        rivers.features.filter(f => f.properties.o === o).forEach(f => trace(p, f.geometry.coordinates));
        return { p, o };
      });
      draw(0);
    }

    function draw(t) {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(still, 0, 0, width, height);

      pointer.r += ((pointer.on ? 150 : 0) - pointer.r) * 0.12;
      if (pointer.r > 2 && relief.complete && relief.naturalWidth) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, pointer.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(relief, ox, oy, W * k, H * k);
        ctx.restore();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, pointer.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.lineCap = 'round';
      for (const { p, o } of streams) {
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(88,170,230,.45)';
        ctx.lineWidth = 0.3 + o * 0.45;
        ctx.stroke(p);
        // traços que descem o rio, da nascente à foz
        ctx.setLineDash([6, 22]);
        ctx.lineDashOffset = -t * 0.018 * (1 + o * 0.25);
        ctx.strokeStyle = 'rgba(170,222,255,.95)';
        ctx.stroke(p);
      }
      ctx.setLineDash([]);
    }

    let visible = true, frame;
    const loop = t => { draw(t); frame = visible && !calm ? requestAnimationFrame(loop) : 0; };
    new IntersectionObserver(([en]) => {
      visible = en.isIntersecting;
      if (visible && !frame && !calm) frame = requestAnimationFrame(loop);
    }).observe(canvas);

    const hero = canvas.parentElement;
    hero.addEventListener('pointermove', ev => {
      if (ev.pointerType === 'touch') return;
      const r = canvas.getBoundingClientRect();
      pointer.x = ev.clientX - r.left;
      pointer.y = ev.clientY - r.top;
      pointer.on = true;
      if (calm) { pointer.r = 150; draw(0); }
    });
    hero.addEventListener('pointerleave', () => { pointer.on = false; if (calm) { pointer.r = 0; draw(0); } });

    let timer;
    window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(resize, 150); });
    resize();
  });
})();
