import { useLayoutEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import gsap from 'gsap';

/**
 * React adaptation of ObsidianUI's MIT-licensed Draggable Marquee.
 * The original interaction model is preserved: seamless looping, pointer
 * momentum, pause on hover/focus, responsive measurement and arrow keys.
 */
function FilmMarquee({ looks, indexes, samplePhoto, buildFilmStyle, buildToneCurve }) {
  const trackRef = useRef(null);
  const frames = useMemo(() => Array.from({ length: 3 }, (_, copyIndex) => indexes.map((lookIndex, frameIndex) => ({
    copyIndex,
    frameIndex,
    itemIndex: copyIndex * indexes.length + frameIndex,
    look: looks[lookIndex]
  }))).flat(), [indexes, looks]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const root = track?.parentElement;
    if (!root) return undefined;
    root.tabIndex = 0;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', 'Film responses. Drag horizontally or use the arrow keys.');
    if (window.matchMedia('(max-width: 980px)').matches) return undefined;

    let x = 0; let velocity = 0; let dragging = false; let hovering = false;
    let lastX = 0; let lastTime = 0; let setWidth = 1; let resizeFrame = 0;
    const setX = gsap.quickSetter(track, 'x', 'px');
    const wrap = value => gsap.utils.wrap(-setWidth, 0, value);
    const measure = () => {
      const originals = [...track.querySelectorAll('[data-marquee-copy="original"]')];
      const styles = getComputedStyle(track);
      const gap = parseFloat(styles.columnGap || styles.gap || 0);
      setWidth = originals.reduce((total, item) => total + item.getBoundingClientRect().width, 0) + gap * Math.max(0, originals.length - 1);
      x = wrap(x); setX(x);
    };
    const scheduleMeasure = () => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(measure); };
    const update = () => {
      if (!dragging) {
        if (!hovering && document.activeElement !== root) x -= .22;
        x += velocity; velocity *= .94;
        if (Math.abs(velocity) < .01) velocity = 0;
      }
      x = wrap(x); setX(x);
    };
    const pointerDown = event => {
      dragging = true; velocity = 0; lastX = event.clientX; lastTime = performance.now();
      root.setPointerCapture(event.pointerId); root.classList.add('is-dragging');
    };
    const pointerMove = event => {
      if (!dragging) return;
      const now = performance.now(); const delta = event.clientX - lastX; const elapsed = Math.max(1, now - lastTime);
      x = wrap(x + delta); velocity = gsap.utils.clamp(-16, 16, (delta / elapsed) * 12); setX(x);
      lastX = event.clientX; lastTime = now;
    };
    const pointerUp = event => {
      if (!dragging) return;
      dragging = false; root.classList.remove('is-dragging');
      if (root.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
    };
    const keyDown = event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault(); velocity = 0;
      const state = { value: x };
      gsap.to(state, { value: x + (event.key === 'ArrowLeft' ? 1 : -1) * root.clientWidth * .32, duration: .45, ease: 'power3.out', onUpdate: () => { x = wrap(state.value); setX(x); } });
    };
    const pointerEnter = () => { hovering = true; };
    const pointerLeave = () => { hovering = false; dragging = false; root.classList.remove('is-dragging'); };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(track);
    track.querySelectorAll('img').forEach(image => { if (!image.complete) image.addEventListener('load', scheduleMeasure, { once: true }); });
    root.addEventListener('pointerdown', pointerDown); root.addEventListener('pointermove', pointerMove); root.addEventListener('pointerup', pointerUp);
    root.addEventListener('pointercancel', pointerUp); root.addEventListener('pointerenter', pointerEnter); root.addEventListener('pointerleave', pointerLeave); root.addEventListener('keydown', keyDown);
    measure(); gsap.ticker.add(update);
    return () => {
      gsap.ticker.remove(update); observer.disconnect(); cancelAnimationFrame(resizeFrame);
      root.removeEventListener('pointerdown', pointerDown); root.removeEventListener('pointermove', pointerMove); root.removeEventListener('pointerup', pointerUp);
      root.removeEventListener('pointercancel', pointerUp); root.removeEventListener('pointerenter', pointerEnter); root.removeEventListener('pointerleave', pointerLeave); root.removeEventListener('keydown', keyDown);
    };
  }, []);

  return <div className="home-film-track" data-film-track ref={trackRef}>
    {frames.map(({ copyIndex, frameIndex, itemIndex, look }) => {
      const style = buildFilmStyle(look);
      const curve = buildToneCurve(style.curve).svgTables;
      const shortName = look.name.split(' / ')[0];
      const treatment = look.name.split(' / ')[1];
      const curveId = `home-curve-${itemIndex}`;
      return <figure className={`home-film-frame${frameIndex === 2 ? ' is-active' : ''}`} data-marquee-copy={copyIndex === 0 ? 'original' : 'duplicate'} aria-hidden={copyIndex === 0 ? undefined : 'true'} key={itemIndex}>
        <svg className="film-filter-defs" aria-hidden="true" focusable="false"><filter id={curveId} colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues={curve.r} /><feFuncG type="table" tableValues={curve.g} /><feFuncB type="table" tableValues={curve.b} /></feComponentTransfer></filter></svg>
        <div className="home-film-frame__image"><img src={samplePhoto} alt={copyIndex === 0 ? `The same photograph developed as ${look.name}` : ''} style={{ filter: `${style.filter} url(#${curveId})` }} /><div className="home-film-frame__grain" aria-hidden="true" /></div>
        <figcaption><strong>{shortName}</strong><span>{treatment}</span></figcaption>
      </figure>;
    })}
  </div>;
}

export function mountFilmMarquee(element, props) {
  const root = createRoot(element);
  flushSync(() => root.render(<FilmMarquee {...props} />));
  return () => root.unmount();
}
