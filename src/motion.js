const query = matchMedia('(prefers-reduced-motion: reduce)');
export const still = () => query.matches;

// Damped spring from 0 to 1, sampled once and replayed through the Web Animations API.
function spring({ stiffness = 170, damping = 20, mass = 1, duration = 900, steps = 45 } = {}) {
  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const wd = w0 * Math.sqrt(1 - zeta * zeta);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * (duration / 1000);
    return i === steps ? 1 : 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t));
  });
}
const curve = spring();

export function enter(el, delay = 0) {
  if (still()) return;
  el.animate(curve.map((p) => ({ opacity: Math.min(1, Math.max(0, p)), transform: `translateY(${(1 - p) * 22}px)` })),
    { duration: 900, delay, fill: 'backwards' });
}

export function reveals() {
  if (still() || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    let i = 0;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      e.target.style.opacity = '';
      enter(e.target, i++ * 70);
    }
  }, { threshold: 0.08 });
  for (const el of document.querySelectorAll('[data-reveal]')) { el.style.opacity = '0'; io.observe(el); }
}

export function scrollFx() {
  const bar = document.querySelector('.progress');
  const hero = document.querySelector('.hero');
  const layers = [...document.querySelectorAll('[data-depth]')];
  let px = 0, py = 0, queued = false;
  const paint = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    for (const el of layers) {
      const d = Number(el.dataset.depth);
      el.style.transform = still() ? '' : `translate3d(${px * d * 12}px, ${py * d * 9 + Math.min(scrollY, 500) * d * 0.06}px, 0)`;
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(paint); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    px = ((e.clientX - r.left) / r.width) * 2 - 1;
    py = ((e.clientY - r.top) / r.height) * 2 - 1;
    queue();
  });
  hero.addEventListener('pointerleave', () => { px = py = 0; queue(); });
  queue();
}

export function spotlight() {
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.spot');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

// Count from the old value to the new one, flashing only when it changed.
export function count(el, next, format) {
  const prev = el.dataset.v === undefined ? null : Number(el.dataset.v);
  if (next === null) { delete el.dataset.v; el.textContent = '—'; return; }
  el.dataset.v = next;
  if (prev === next) return;
  if (still() || document.hidden) { el.textContent = format(next); return; }
  const from = prev ?? next * 0.9, start = performance.now();
  const step = (now) => {
    if (Number(el.dataset.v) !== next) return;
    const t = Math.min(1, (now - start) / 600);
    el.textContent = format(t === 1 ? next : from + (next - from) * (1 - (1 - t) ** 3));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  if (prev !== null) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
}
