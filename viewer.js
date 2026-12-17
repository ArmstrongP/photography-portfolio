// armstrongpeterson.com — masonry layout + full-screen viewer. No libraries.
(() => {
  const stream = document.getElementById('stream');
  if (!stream) return;
  const tiles = [...stream.querySelectorAll('.ph')];

  // ---------- fade photos in as they load ----------
  for (const a of tiles) {
    const img = a.querySelector('img');
    if (img.complete && img.naturalWidth) img.classList.add('in');
    else img.addEventListener('load', () => img.classList.add('in'), { once: true });
  }

  // ---------- masonry: 3 columns desktop, 2 tablet, 1 phone ----------
  let currentCols = 0;
  function layout() {
    const w = window.innerWidth;
    const n = w < 600 ? 1 : w < 900 ? 2 : 3;
    if (n === currentCols) return;
    currentCols = n;
    const cols = Array.from({ length: n }, () => {
      const d = document.createElement('div');
      d.className = 'col';
      return d;
    });
    const heights = new Array(n).fill(0);
    for (const a of tiles) {
      // pick the shortest column (small tolerance keeps a left-to-right reading order)
      let k = 0;
      for (let i = 1; i < n; i++) if (heights[i] < heights[k] - 0.05) k = i;
      cols[k].appendChild(a);
      heights[k] += 1 / parseFloat(a.dataset.ar) + 0.03;
    }
    stream.replaceChildren(...cols);
    stream.classList.add('masonry');
  }
  layout();
  let t;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(layout, 120); });

  // ---------- full-screen viewer ----------
  const lb = document.createElement('div');
  lb.className = 'lb';
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.innerHTML =
    '<div class="lb-stage"></div>' +
    '<button class="lb-prev" aria-label="Previous photo">‹</button>' +
    '<button class="lb-next" aria-label="Next photo">›</button>' +
    '<button class="lb-close" aria-label="Close">×</button>';
  document.body.appendChild(lb);
  const stage = lb.querySelector('.lb-stage');
  let index = -1;

  function pictureFor(i) {
    const pic = tiles[i].querySelector('picture').cloneNode(true);
    pic.querySelectorAll('source').forEach((s) => (s.sizes = '100vw'));
    const img = pic.querySelector('img');
    img.sizes = '100vw';
    img.removeAttribute('loading');
    img.removeAttribute('width');
    img.removeAttribute('height');
    img.classList.remove('in');
    img.draggable = false;
    return pic;
  }

  function preload(i) {
    if (i < 0 || i >= tiles.length) return;
    const src = tiles[i].querySelector('source[type="image/webp"]');
    const im = new Image();
    im.sizes = '100vw';
    im.srcset = src.srcset;
  }

  function show(i) {
    index = (i + tiles.length) % tiles.length;
    stage.replaceChildren(pictureFor(index));
    preload(index + 1);
    preload(index - 1);
  }

  function open(i) {
    show(i);
    lb.classList.add('open');
    document.documentElement.style.overflow = 'hidden';
    history.pushState({ lb: true }, '');
  }

  function close(fromHistory) {
    if (!lb.classList.contains('open')) return;
    lb.classList.remove('open');
    document.documentElement.style.overflow = '';
    stage.replaceChildren();
    tiles[index]?.focus({ preventScroll: true });
    if (!fromHistory && history.state?.lb) history.back();
  }

  tiles.forEach((a, i) => a.addEventListener('click', (e) => { e.preventDefault(); open(i); }));
  lb.querySelector('.lb-close').addEventListener('click', () => close());
  lb.querySelector('.lb-prev').addEventListener('click', (e) => { e.stopPropagation(); show(index - 1); });
  lb.querySelector('.lb-next').addEventListener('click', (e) => { e.stopPropagation(); show(index + 1); });
  window.addEventListener('popstate', () => close(true));

  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') show(index + 1);
    else if (e.key === 'ArrowLeft') show(index - 1);
  });

  // swipe left/right for next/previous, swipe down or tap to close
  let sx = 0, sy = 0, dx = 0, dy = 0, down = false;
  stage.addEventListener('pointerdown', (e) => {
    down = true; sx = e.clientX; sy = e.clientY; dx = dy = 0;
    stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!down) return;
    dx = e.clientX - sx; dy = e.clientY - sy;
    const img = stage.querySelector('img');
    if (!img) return;
    if (Math.abs(dx) > Math.abs(dy)) img.style.transform = `translateX(${dx}px)`;
    else if (dy > 0) { img.style.transform = `translateY(${dy}px)`; img.style.opacity = String(Math.max(0.3, 1 - dy / 400)); }
  });
  const end = () => {
    if (!down) return;
    down = false;
    stage.classList.remove('dragging');
    const img = stage.querySelector('img');
    if (img) { img.style.transform = ''; img.style.opacity = ''; }
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
    else if (dy > 80) close();
    else if (Math.abs(dx) < 6 && Math.abs(dy) < 6) close();
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('pointerleave', end);
})();
