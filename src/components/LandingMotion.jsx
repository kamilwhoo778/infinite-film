import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, animate, motion, stagger } from 'motion/react';

const profiles = [
  { id: 'warm', name: 'Warm Negative', note: 'Warm skin · soft highlights', filter: 'saturate(.82) contrast(.91) sepia(.16) brightness(1.035) hue-rotate(-5deg)' },
  { id: 'cool', name: 'Night Flash', note: 'Cool shadows · direct color', filter: 'saturate(.9) contrast(1.12) brightness(.96) hue-rotate(12deg)' },
  { id: 'faded', name: 'Expired Summer', note: 'Faded color · lifted blacks', filter: 'saturate(.68) contrast(.84) sepia(.08) brightness(1.08)' }
];

function FilmPreview() {
  const [profile, setProfile] = useState(profiles[0]);
  const [split, setSplit] = useState(52);

  return (
    <section className="film-preview" aria-labelledby="preview-title">
      <div className="film-preview__intro">
        <p className="mono">A LOOK, BEFORE YOU COMMIT</p>
        <h2 id="preview-title">One frame.<br /><em>Three directions.</em></h2>
        <p className="film-preview__copy">Choose a film response, then drag the comparison to see what changes.</p>
      </div>
      <div className="film-preview__workbench">
        <div className="film-preview__image">
          <img src="/assets/editorial-film.png" alt="Portrait photograph in a concrete courtyard, used to preview film responses" />
          <div className="film-preview__developed" style={{ clipPath: `inset(0 0 0 ${split}%)` }} aria-hidden="true">
            <img src="/assets/editorial-film.png" alt="" style={{ filter: profile.filter }} />
          </div>
          <span className="film-preview__side film-preview__side--raw">Original</span>
          <span className="film-preview__side film-preview__side--look">{profile.name}</span>
          <div className="film-preview__divider" style={{ left: `${split}%` }} aria-hidden="true"><span /></div>
        </div>
        <div className="film-preview__controls">
          <label className="film-preview__compare-label" htmlFor="look-comparison">Compare original and look</label>
          <input id="look-comparison" className="film-preview__range" type="range" min="0" max="100" value={split} onChange={event => setSplit(Number(event.target.value))} aria-valuetext={`${split}% original`} style={{ '--split': `${split}%` }} />
          <div className="film-preview__range-ends" aria-hidden="true"><span>Original</span><span>Developed</span></div>
          <div className="film-preview__profile-list" role="group" aria-label="Choose a film response">
            {profiles.map(item => (
              <motion.button key={item.id} type="button" className={`film-preview__profile${profile.id === item.id ? ' is-active' : ''}`} onClick={() => setProfile(item)} whileTap={{ scale: .98 }} aria-pressed={profile.id === item.id}>
                <span>{item.name}</span><span>{item.note}</span>
              </motion.button>
            ))}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={profile.id} className="film-preview__selected" initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: .2 }} aria-live="polite">
              Sample direction: <strong>{profile.name}</strong>. The lab keeps the full response editable and ready to export for Lightroom.
            </motion.p>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function LandingMotion({ container }) {
  useLayoutEffect(() => {
    if (!container) return undefined;
    const controls = [];
    controls.push(animate(container.querySelectorAll('.hero-line'), { transform: ['translateY(105%)', 'translateY(0%)'] }, { duration: .8, delay: stagger(.08), ease: [.16, 1, .3, 1] }));
    controls.push(animate(container.querySelectorAll('.hero-kicker,.hero-foot'), { opacity: [0, 1], transform: ['translateY(12px)', 'translateY(0px)'] }, { duration: .55, delay: stagger(.08, { startDelay: .2 }), ease: [.16, 1, .3, 1] }));
    return () => controls.forEach(control => control?.cancel?.());
  }, [container]);
  return null;
}

export function mountLandingMotion(element, container) {
  const root = createRoot(element);
  root.render(<LandingMotion container={container} />);
  return () => root.unmount();
}

export function mountFilmPreview(element) {
  if (!element) return () => {};
  const root = createRoot(element);
  root.render(<FilmPreview />);
  return () => root.unmount();
}
