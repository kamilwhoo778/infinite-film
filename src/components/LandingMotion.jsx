import { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { animate, inView, scroll, stagger } from 'motion';

function LandingMotion({ container }) {
  useLayoutEffect(() => {
    if (!container) return undefined;
    const controls = [];
    controls.push(animate(container.querySelectorAll('.hero-line'), { transform: ['translateY(112%)', 'translateY(0%)'] }, { duration: 1.05, delay: stagger(.09), ease: [.16, 1, .3, 1] }));
    controls.push(animate(container.querySelectorAll('.hero-kicker,.hero-foot'), { opacity: [0, 1], transform: ['translateY(18px)', 'translateY(0px)'] }, { duration: .72, delay: stagger(.08, { startDelay: .28 }), ease: [.16, 1, .3, 1] }));
    const revealStops = [];
    container.querySelectorAll('[data-motion-reveal]').forEach(group => {
      const children = [...group.children];
      children.forEach(child => { child.style.opacity = '0'; child.style.transform = 'translateY(34px)'; });
      revealStops.push(inView(group, () => { controls.push(animate(children, { opacity: 1, transform: 'translateY(0px)' }, { duration: .78, delay: stagger(.08), ease: [.16, 1, .3, 1] })); }, { amount: .25 }));
    });
    const rows = container.querySelectorAll('[data-motion-row]');
    rows.forEach(row => { row.style.opacity = '0'; row.style.transform = 'translateX(56px)'; });
    const rowsStop = inView(container.querySelector('.dna-list'), () => { controls.push(animate(rows, { opacity: 1, transform: 'translateX(0px)' }, { duration: .72, delay: stagger(.09), ease: [.16, 1, .3, 1] })); }, { amount: .3 });
    const parallax = [
      ['.frame-image', '.feature-frame', ['scale(1.1) translateY(-2%)', 'scale(1) translateY(2%)']],
      ['.camera-story__main-image', '.camera-story__hero', ['scale(1.1) translateY(-2%)', 'scale(1) translateY(2%)']],
      ['.camera-story__detail-image img', '.camera-story__detail', ['scale(1.08) translateX(-2%)', 'scale(1) translateX(1%)']],
      ['.brand-signature__loop', '.brand-signature__field', ['scale(.84) rotate(4deg) translateX(5%)', 'scale(1) rotate(0deg) translateX(0%)']],
      ['.emulsion-band img', '.emulsion-band', ['scale(1.12) translateX(-4%)', 'scale(1.12) translateX(4%)']]
    ];
    parallax.forEach(([targetSelector, sectionSelector, transform]) => {
      const target = container.querySelector(targetSelector); const section = container.querySelector(sectionSelector);
      if (target && section) controls.push(scroll(animate(target, { transform }, { ease: 'linear' }), { target: section, offset: ['start end', 'end start'] }));
    });
    const hero = container.querySelector('.hero'); const first = container.querySelector('.hero-line--a'); const second = container.querySelector('.hero-line--b');
    if (hero && first && second) {
      controls.push(scroll(animate(first, { transform: ['translateX(0%)', 'translateX(-6%)'] }, { ease: 'linear' }), { target: hero, offset: ['start start', 'end start'] }));
      controls.push(scroll(animate(second, { transform: ['translateX(0%)', 'translateX(5%)'] }, { ease: 'linear' }), { target: hero, offset: ['start start', 'end start'] }));
    }
    return () => { controls.forEach(control => control?.cancel?.()); revealStops.forEach(stop => stop?.()); rowsStop?.(); };
  }, [container]);
  return null;
}

export function mountLandingMotion(element, container) {
  const root = createRoot(element);
  root.render(<LandingMotion container={container} />);
  return () => root.unmount();
}
