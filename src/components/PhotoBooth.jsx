import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AnimatePresence, motion } from 'motion/react';

const SAMPLE = '/assets/editorial-film.png';
const MAX_FILE_BYTES = 24 * 1024 * 1024;
const FEATURED = [0, 1, 5, 8];
const FRAME_OPTIONS = [
  { id: 'clean', name: 'Clean' },
  { id: 'print', name: 'Print' },
  { id: 'film', name: '35 mm' }
];

const safeName = value => value.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function addPhotoFrame(blob, frame) {
  if (frame === 'clean') return blob;
  const url = URL.createObjectURL(blob);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    const shortEdge = Math.min(image.naturalWidth, image.naturalHeight);
    const unit = Math.max(14, Math.round(shortEdge * .055));
    const side = frame === 'film' ? unit * 1.25 : unit;
    const top = frame === 'film' ? unit * .42 : unit;
    const bottom = frame === 'film' ? unit * .42 : unit * 2.15;
    const fullWidth = image.naturalWidth + side * 2;
    const fullHeight = image.naturalHeight + top + bottom;
    const scale = Math.min(1, Math.sqrt(24_000_000 / (fullWidth * fullHeight)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(fullWidth * scale);
    canvas.height = Math.round(fullHeight * scale);
    const context = canvas.getContext('2d');
    context.scale(scale, scale);
    context.fillStyle = frame === 'film' ? '#191713' : '#eee6d7';
    context.fillRect(0, 0, fullWidth, fullHeight);
    context.drawImage(image, side, top);
    if (frame === 'film') {
      const holeWidth = Math.max(4, unit * .29);
      const holeHeight = Math.max(7, unit * .47);
      const gap = unit * 1.18;
      context.fillStyle = '#eee6d7';
      for (let y = top + gap * .3; y < fullHeight - bottom - holeHeight; y += gap) {
        context.fillRect((side - holeWidth) / 2, y, holeWidth, holeHeight);
        context.fillRect(fullWidth - (side + holeWidth) / 2, y, holeWidth, holeHeight);
      }
    }
    return await new Promise((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not make the print.')), 'image/jpeg', .94));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoBooth({ looks, renderPhoto, onContinue }) {
  const [file, setFile] = useState(null);
  const [source, setSource] = useState('');
  const [lookIndex, setLookIndex] = useState(() => {
    const requested = Number(new URLSearchParams(window.location.search).get('look'));
    return Number.isInteger(requested) && requested >= 0 && requested < looks.length ? requested : 0;
  });
  const requestedLookRef = useRef(new URLSearchParams(window.location.search).has('look'));
  const [variation, setVariation] = useState(null);
  const [frame, setFrame] = useState('print');
  const [developed, setDeveloped] = useState(null);
  const [photoSize, setPhotoSize] = useState(null);
  const [mediaSize, setMediaSize] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);
  const stageRef = useRef(null);
  const sourceUrlRef = useRef('');
  const outputUrlRef = useRef('');
  const requestRef = useRef(0);
  const look = looks[lookIndex];
  const activeLook = useMemo(() => {
    const next = structuredClone(look);
    if (variation) {
      for (const [index, shift] of variation) next.values[index] = Math.max(0, Math.min(100, next.values[index] + shift));
    }
    return next;
  }, [look, variation]);
  const hasPhoto = Boolean(source);

  useEffect(() => () => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
  }, []);

  useEffect(() => {
    if (!source) { setPhotoSize(null); return undefined; }
    let active = true;
    const image = new Image();
    image.src = source;
    image.decode().then(() => {
      if (active) setPhotoSize({ width: image.naturalWidth, height: image.naturalHeight });
    }).catch(() => { if (active) setError('This photo could not be opened. Try another one.'); });
    return () => { active = false; };
  }, [source]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || !photoSize) return undefined;
    const fit = () => {
      const bounds = stage.getBoundingClientRect();
      const allowance = frame === 'film' ? 100 : frame === 'print' ? 86 : 24;
      const scale = Math.min((bounds.width - allowance) / photoSize.width, (bounds.height - allowance) / photoSize.height);
      setMediaSize({ width: Math.max(1, photoSize.width * scale), height: Math.max(1, photoSize.height * scale) });
    };
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    fit();
    return () => observer.disconnect();
  }, [photoSize, frame]);

  useEffect(() => {
    if (!source) return undefined;
    const token = ++requestRef.current;
    let cancelled = false;
    let nextUrl = '';
    setBusy(true);
    setError('');
    const develop = async () => {
      try {
        const image = new Image();
        image.src = source;
        await image.decode();
        const result = await renderPhoto(image, activeLook, 1100, .9);
        if (cancelled || token !== requestRef.current) return;
        nextUrl = URL.createObjectURL(result.blob);
        const previousUrl = outputUrlRef.current;
        outputUrlRef.current = nextUrl;
        setDeveloped({ url: nextUrl, lookIndex });
        if (previousUrl) window.setTimeout(() => URL.revokeObjectURL(previousUrl), 1200);
      } catch {
        if (!cancelled && token === requestRef.current) setError('Could not develop this frame. Try another photo.');
      } finally {
        if (!cancelled && token === requestRef.current) setBusy(false);
      }
    };
    const timer = window.setTimeout(develop, 35);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (nextUrl && nextUrl !== outputUrlRef.current) URL.revokeObjectURL(nextUrl);
    };
  }, [source, activeLook, lookIndex, renderPhoto]);

  const useFile = selected => {
    if (!selected) return;
    if (!/^image\/(jpeg|png|webp)$/.test(selected.type)) { setError('Choose a JPG, PNG or WEBP photo.'); return; }
    if (selected.size > MAX_FILE_BYTES) { setError('That photo is too large. The limit is 24 MB.'); return; }
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    const url = URL.createObjectURL(selected);
    sourceUrlRef.current = url;
    setFile(selected);
    setDeveloped(null);
    setMediaSize(null);
    setSource(url);
    if (!requestedLookRef.current) setLookIndex(FEATURED[Math.floor(Math.random() * FEATURED.length)]);
    requestedLookRef.current = false;
    setVariation(null);
    setError('');
  };

  const useSample = () => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
    sourceUrlRef.current = '';
    setFile(null);
    setDeveloped(null);
    setMediaSize(null);
    setSource(SAMPLE);
    if (!requestedLookRef.current) setLookIndex(0);
    requestedLookRef.current = false;
    setVariation(null);
    setError('');
  };

  const rollAgain = () => {
    const pool = looks.map((_, index) => index).filter(index => index !== lookIndex);
    setLookIndex(pool[Math.floor(Math.random() * pool.length)]);
    setVariation([[1, Math.round((Math.random() - .5) * 12)], [2, Math.round((Math.random() - .5) * 6)], [5, Math.round((Math.random() - .5) * 10)]]);
  };

  const savePhoto = async () => {
    if (!source || busy || saving) return;
    setSaving(true);
    setError('');
    try {
      const image = new Image();
      image.src = source;
      await image.decode();
      const result = await renderPhoto(image, activeLook, 0, .94);
      const blob = await addPhotoFrame(result.blob, frame);
      download(blob, `${safeName(file?.name || 'sample')}-${safeName(look.name.split(' / ')[0])}-${frame}.jpg`);
    } catch {
      setError('The download did not finish. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const chooseFile = event => { useFile(event.target.files?.[0]); event.target.value = ''; };

  return (
    <section className="booth" aria-labelledby="booth-title" onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={event => { event.preventDefault(); setDragging(false); useFile(event.dataTransfer.files?.[0]); }}>
      <input className="booth-file" ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseFile} aria-label="Choose your photo" />
      <div className="booth-intro">
        <div><span className="booth-eyebrow">Your little film booth</span><h1 id="booth-title">Give your photo<br /><em>a past.</em></h1></div>
        <p>One photo. A whole roll of possibilities.</p>
      </div>

      <div className="booth-workspace">
        <div className={`booth-stage${dragging ? ' is-dragging' : ''}`} ref={stageRef}>
          {hasPhoto && mediaSize ? (
            <div className={`booth-mat booth-mat--${frame}`}>
              <div className="booth-photo" style={{ width: mediaSize.width, height: mediaSize.height }}>
                <img className="booth-original" src={source} alt={file ? 'Your original photograph' : 'Sample photograph'} />
                <AnimatePresence initial={false}>{developed && !comparing && <motion.img className="booth-developed" key={developed.url} src={developed.url} alt={file ? `Your photograph with the ${looks[developed.lookIndex].name} look` : `Sample photograph with the ${looks[developed.lookIndex].name} look`} initial={{ clipPath: 'polygon(0 0, 0 0, 2% 20%, 0 42%, 3% 65%, 0 82%, 0 100%, 0 100%)' }} animate={{ clipPath: 'polygon(0 0, 100% 0, 100% 20%, 100% 42%, 100% 65%, 100% 82%, 100% 100%, 0 100%)' }} exit={{ opacity: 0 }} transition={{ duration: .85, ease: [.2, .72, .18, 1] }} />}</AnimatePresence>
                {busy && <div className="booth-scanner" aria-hidden="true"><span /></div>}
              </div>
              {frame === 'film' && <><span className="booth-perfs booth-perfs--left" aria-hidden="true" /><span className="booth-perfs booth-perfs--right" aria-hidden="true" /></>}
            </div>
          ) : hasPhoto ? <div className="booth-loading" role="status">Loading frame…</div> : (
            <div className="booth-empty">
              <motion.img src="/assets/film-canister-doodle.webp" alt="" initial={{ rotate: -9, y: 14, opacity: 0 }} animate={{ rotate: [-5, -2, -5], y: [0, -5, 0], opacity: 1 }} transition={{ duration: 5, ease: [.45, 0, .55, 1], repeat: Infinity }} />
              <strong>{dragging ? 'Let it drop.' : 'A photo goes here.'}</strong>
              <button className="booth-button booth-button--primary" type="button" onClick={() => inputRef.current?.click()}>Choose a photo</button>
              <button className="booth-sample" type="button" onClick={useSample}>Or try the sample</button>
            </div>
          )}
          {hasPhoto && developed && <button className="booth-compare" type="button" aria-label="Hold to see the original photograph" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); setComparing(true); }} onPointerUp={() => setComparing(false)} onPointerCancel={() => setComparing(false)} onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') setComparing(true); }} onKeyUp={() => setComparing(false)}>Hold to compare</button>}
        </div>

        <aside className="booth-console" aria-label="Film booth controls">
          <div className="booth-console__top"><span className="booth-eyebrow">{hasPhoto ? 'Your developed frame' : 'Start here'}</span><span className="booth-counter">{String(lookIndex + 1).padStart(2, '0')} / {String(looks.length).padStart(2, '0')}</span></div>
          <div className="booth-look"><span>On this roll</span><h2>{look.name.split(' / ')[0]}</h2><p>{look.recipe}</p></div>
          {hasPhoto ? <>
            <div className="booth-frame-group"><span className="booth-section-label">Pick a frame</span><div className="booth-frame-options" role="group" aria-label="Photo frame style">{FRAME_OPTIONS.map(option => <button key={option.id} type="button" className={`booth-frame-choice${frame === option.id ? ' is-selected' : ''}`} aria-pressed={frame === option.id} onClick={() => setFrame(option.id)}><span className={`booth-frame-icon booth-frame-icon--${option.id}`} aria-hidden="true" /><span>{option.name}</span></button>)}</div></div>
            <div className="booth-primary-actions"><button className="booth-button booth-button--reroll" type="button" disabled={busy || saving} onClick={rollAgain}>Not feeling it? <span>Try another.</span></button><button className="booth-button booth-button--primary" type="button" disabled={busy || saving || !developed} onClick={savePhoto}>{saving ? 'Preparing photo…' : 'Save photo'}</button></div>
            <div className="booth-secondary-actions"><button type="button" onClick={() => inputRef.current?.click()}>New photo</button><button type="button" onClick={() => onContinue(file, lookIndex)}>Fine-tune in lab</button></div>
          </> : <p className="booth-instruction">Drop a JPG, PNG or WEBP anywhere here. Up to 24 MB.</p>}
          <p className="booth-feedback" role={error ? 'alert' : 'status'} aria-live="polite">{error || (busy ? 'Developing your film…' : hasPhoto ? 'Ready to keep or keep rolling.' : '')}</p>
        </aside>
      </div>

      <div className="booth-roll" id="booth-looks"><div className="booth-roll__heading"><span className="booth-eyebrow">A few favorites</span><span>Pick one, or let the booth surprise you.</span></div><div className="booth-roll__list" role="group" aria-label="Choose a film look">{FEATURED.map((index, position) => <button className={`booth-roll__choice booth-roll__choice--${position}${lookIndex === index ? ' is-selected' : ''}`} key={index} type="button" aria-pressed={lookIndex === index} onClick={() => { setLookIndex(index); setVariation(null); }}><span className="booth-roll__swatch" aria-hidden="true" /><strong>{looks[index].name.split(' / ')[0]}</strong><small>{['soft skin', 'sun-warm', 'black & white', 'night glow'][position]}</small></button>)}</div></div>
    </section>
  );
}

export function mountFilmPreview(element, props) {
  if (!element) return () => {};
  const root = createRoot(element);
  root.render(<PhotoBooth {...props} />);
  return () => root.unmount();
}
