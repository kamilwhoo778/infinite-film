import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, animate, motion, stagger } from 'motion/react';

function FilmPreview({ looks, renderPhoto, onContinue }) {
  const [lookIndex, setLookIndex] = useState(0);
  const [split, setSplit] = useState(52);
  const [amount, setAmount] = useState(82);
  const [strengthOpen, setStrengthOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [source, setSource] = useState('/assets/editorial-film.png');
  const [developed, setDeveloped] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [photoSize, setPhotoSize] = useState(null);
  const [mediaSize, setMediaSize] = useState(null);
  const request = useRef(0);
  const developedRef = useRef('');
  const previewRef = useRef(null);
  const mediaRef = useRef(null);
  const look = looks[lookIndex];
  const setSplitFromPointer = event => {
    const bounds = mediaRef.current?.getBoundingClientRect();
    if (!bounds?.width) return;
    setSplit(Math.min(100, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * 100)));
  };

  useEffect(() => {
    if (!file) { setSource('/assets/editorial-film.png'); return undefined; }
    const url = URL.createObjectURL(file);
    setSource(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    let active = true;
    const image = new Image();
    image.src = source;
    image.decode().then(() => {
      if (active) setPhotoSize({ width: image.naturalWidth, height: image.naturalHeight });
    }).catch(() => { if (active) setPhotoSize(null); });
    return () => { active = false; };
  }, [source]);

  useLayoutEffect(() => {
    const stage = previewRef.current;
    if (!stage || !photoSize?.width || !photoSize?.height) return undefined;
    const fit = () => {
      const bounds = stage.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const scale = Math.min(bounds.width / photoSize.width, bounds.height / photoSize.height);
      const next = { width: photoSize.width * scale, height: photoSize.height * scale };
      setMediaSize(previous => previous && Math.abs(previous.width - next.width) < .5 && Math.abs(previous.height - next.height) < .5 ? previous : next);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    fit();
    return () => observer.disconnect();
  }, [photoSize, source]);

  useEffect(() => {
    const token = ++request.current;
    let outputUrl = '';
    let cancelled = false;
    setBusy(true); setError('');
    const develop = async () => {
      try {
        const image = new Image();
        image.src = source;
        await image.decode();
        const previewLook = structuredClone(look);
        previewLook.values[9] = amount;
        const result = await renderPhoto(image, previewLook);
        if (cancelled || token !== request.current) return;
        outputUrl = URL.createObjectURL(result.blob);
        if (developedRef.current) URL.revokeObjectURL(developedRef.current);
        developedRef.current = outputUrl;
        setDeveloped(outputUrl);
      } catch {
        if (!cancelled) setError('This frame could not be developed. Try another image.');
      } finally { if (!cancelled && token === request.current) setBusy(false); }
    };
    const timer = window.setTimeout(develop, 90);
    return () => { cancelled = true; window.clearTimeout(timer); if (outputUrl && token !== request.current) URL.revokeObjectURL(outputUrl); };
  }, [source, look, amount, renderPhoto]);

  useEffect(() => () => { if (developedRef.current) URL.revokeObjectURL(developedRef.current); }, []);

  const useFile = selected => {
    if (!selected) return;
    if (!/^image\/(jpeg|png|webp)$/.test(selected.type)) { setError('Choose a JPG, PNG or WEBP image.'); return; }
    if (selected.size > 24 * 1024 * 1024) { setError('Image is too large. Maximum file size is 24 MB.'); return; }
    setError(''); setFile(selected);
  };
  const chooseFile = event => { useFile(event.target.files?.[0]); event.target.value = ''; };

  return (
    <section className="film-preview" aria-labelledby="preview-title">
      <div className="film-preview__intro">
        <p className="mono">A LOOK, BEFORE YOU COMMIT</p>
        <h2 id="preview-title">One frame.<br /><em>Three directions.</em></h2>
        <p className="film-preview__copy">Preview a film look. Add your own frame when you’re ready.</p>
        <label className="film-preview__upload">{file ? 'Change photo' : 'Add your photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} /></label>
        <p className="film-preview__file-note" aria-live="polite">{file ? file.name : 'JPG, PNG or WEBP · up to 24 MB'}</p>
      </div>
      <div className="film-preview__workbench">
        <div className={`film-preview__image${dragging ? ' is-dragging' : ''}`} ref={previewRef}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); useFile(event.dataTransfer.files?.[0]); }}>
          {mediaSize ? <div className="film-preview__media" ref={mediaRef} style={{ width: `${mediaSize.width}px`, height: `${mediaSize.height}px` }}>
            <img src={source} alt={file ? 'Your original photograph' : 'Sample portrait photograph'} />
            {developed && <div className="film-preview__developed" style={{ clipPath: `inset(0 0 0 ${split}%)` }} aria-hidden="true"><img src={developed} alt="" /></div>}
            <span className="film-preview__side film-preview__side--raw">Original</span>
            <span className="film-preview__side film-preview__side--look">{look.name.split(' / ')[0]}</span>
            <div className="film-preview__divider" style={{ left: `${split}%` }} aria-hidden="true" onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); setSplitFromPointer(event); }} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) setSplitFromPointer(event); }} onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}><span /></div>
            {busy && <span className="film-preview__status" role="status">Developing preview…</span>}
          </div> : <span className="film-preview__status" role="status">Preparing photo preview…</span>}
        </div>
        <div className="film-preview__controls">
          <label className="film-preview__compare-label" htmlFor="look-comparison">Compare original and developed</label>
          <input id="look-comparison" className="film-preview__range" type="range" min="0" max="100" value={split} onChange={event => setSplit(Number(event.target.value))} aria-valuetext={`${split}% original`} style={{ '--split': `${split}%` }} />
          <div className="film-preview__range-ends" aria-hidden="true"><span>Original</span><span>Developed</span></div>
          <div className="film-preview__profile-list" role="group" aria-label="Choose a film response">
            {[0, 4, 5].map(index => {
              const item = looks[index];
              return <motion.button key={item.name} type="button" className={`film-preview__profile${lookIndex === index ? ' is-active' : ''}`} onClick={() => setLookIndex(index)} whileTap={{ scale: .99 }} aria-pressed={lookIndex === index}>
                <span>{item.name.split(' / ')[0]}</span>
              </motion.button>;
            })}
          </div>
          <AnimatePresence mode="wait" initial={false}><motion.p key={look.name} className="film-preview__selected" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: .18 }} aria-live="polite">{look.recipe}</motion.p></AnimatePresence>
          <div className="film-preview__strength">
            <button className="film-preview__strength-toggle" type="button" aria-expanded={strengthOpen} aria-controls="look-strength-control" onClick={() => setStrengthOpen(open => !open)}>
              <span>Look strength</span><output>{amount}%</output>
            </button>
            {strengthOpen && <input id="look-strength-control" aria-label="Look strength" className="film-preview__range" type="range" min="0" max="100" value={amount} onChange={event => setAmount(Number(event.target.value))} aria-valuetext={`${amount}% look strength`} />}
          </div>
          {error && <p className="film-preview__error" role="alert">{error}</p>}
          <button className="film-preview__continue" type="button" onClick={() => onContinue(file, lookIndex)} disabled={busy}>{file ? 'Edit this photo' : 'Open this look in the lab'}</button>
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

export function mountFilmPreview(element, props) {
  if (!element) return () => {};
  const root = createRoot(element);
  root.render(<FilmPreview {...props} />);
  return () => root.unmount();
}
