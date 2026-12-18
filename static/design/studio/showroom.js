// NOVA turntable. Each byte indexes a character density and a livery mask.
// Keeping the light samples instead of bitmaps lets us draw real type at any DPI.
const cols = 200,
  rows = 106,
  angles = 144;
const ramp = '  .,:;=-+x*~7o0OXSZ8%#&@@';
const fixed = { Perspective: 0, Side: angles, Top: angles + 1, Front: angles + 2 };

export async function showroom() {
  const canvas = document.querySelector('#nova');
  const context = canvas.getContext('2d');
  const response = await fetch(new URL('./nova.dat', import.meta.url));
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const [buffer] = await Promise.all([
    new Response(stream).arrayBuffer(),
    document.fonts.load('500 12px Plex'),
  ]);
  const data = new Uint8Array(buffer);
  const controls = document.querySelector('#angles');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let angle = 0,
    selected = 'Perspective',
    start,
    spin = false,
    clock;
  const frames = new Map();
  let drawn;
  function paint() {
    const index = fixed[selected] || ((Math.round(angle) % angles) + angles) % angles;
    const w = canvas.width,
      h = canvas.height;
    if (!w || !h || drawn === index) return;
    drawn = index;
    if (!frames.has(index)) {
      const plate = document.createElement('canvas');
      plate.width = w;
      plate.height = h;
      const ctx = plate.getContext('2d');
      const unit = Math.min(w / 197, h / 103);
      ctx.font = '500 ' + unit * 1.48 + 'px Plex';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const offset = index * cols * rows;
      for (let i = 0; i < cols * rows; i++) {
        const value = data[offset + i];
        if (value === 32) continue;
        const tone = value % 32;
        const x = i % cols,
          y = Math.floor(i / cols);
        ctx.fillStyle = value > 63 ? '#f5300d' : '#030405';
        ctx.globalAlpha = Math.min(1, 0.47 + tone * 0.063);
        ctx.fillText(ramp[tone], w / 2 + (x - 100) * unit, h / 2 + (y - 53) * unit);
      }
      if (frames.size >= 5) frames.delete(frames.keys().next().value);
      frames.set(index, plate);
    }
    context.clearRect(0, 0, w, h);
    context.drawImage(frames.get(index), 0, 0);
  }
  function change(view, rotation = 0) {
    angle = rotation;
    if (selected !== view) {
      selected = view;
      for (const b of controls.querySelectorAll('button'))
        b.setAttribute('aria-pressed', String(b.textContent === view));
    }
    paint();
  }
  function rotate(on) {
    spin = on;
    const button = document.querySelector('#spin');
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'Pause' : 'Rotate';
    clearInterval(clock);
    if (on)
      clock = setInterval(() => {
        if (document.hidden || document.querySelector('dialog[open]')) return;
        change('Perspective', angle + 1);
      }, 45);
  }
  new ResizeObserver(() => {
    const scale = Math.min(2.5, Math.max(1.5, devicePixelRatio));
    canvas.width = Math.round(canvas.clientWidth * scale);
    canvas.height = Math.round(canvas.clientHeight * scale);
    frames.clear();
    drawn = undefined;
    paint();
  }).observe(canvas);
  canvas.onpointerdown = (e) => {
    rotate(false);
    canvas.setPointerCapture(e.pointerId);
    start = { x: e.clientX, angle };
  };
  canvas.onlostpointercapture = () => (start = null);
  canvas.onpointermove = (e) => {
    if (!start) return;
    change('Perspective', start.angle + ((e.clientX - start.x) * angles) / canvas.clientWidth);
  };
  canvas.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    rotate(false);
    change('Perspective', angle + (e.key === 'ArrowRight' ? 1 : -1));
  };
  controls.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    rotate(false);
    change(b.textContent);
  };
  document.querySelector('#spin').onclick = () => rotate(!spin);
  window.addEventListener('hashchange', () => rotate(false));
  if (!reduce.matches)
    canvas.animate(
      [
        { opacity: 0, transform: 'translateX(3%)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 320, easing: 'ease-out' },
    );
}
