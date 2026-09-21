import '@fontsource-variable/instrument-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '../src/styles.css';
import barba from '@barba/core';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const samplePhoto = '/assets/editorial-film.png';

const looks = [
  { name: 'Sunday in Lisbon', family: 'WARM NEGATIVE', recipe: 'Warm negative · lifted black · fine grain', filter: 'contrast(.95) saturate(.86) sepia(.12) hue-rotate(-6deg) brightness(1.03)', iso: 400, values: [64,32,42,58,70,18,72,21,78] },
  { name: 'Tokyo After Rain', family: 'TOKYO NIGHT', recipe: 'Cyan shadow · wet black · tungsten bloom', filter: 'contrast(1.12) saturate(.76) sepia(.04) hue-rotate(161deg) brightness(.91)', iso: 800, values: [51,68,22,72,29,66,58,34,82] },
  { name: "Dad's Camera, 1997", family: 'GOLDEN CONSUMER', recipe: 'Golden dye · soft focus · honest color', filter: 'contrast(.88) saturate(.92) sepia(.2) hue-rotate(-12deg) brightness(1.05)', iso: 200, values: [71,39,55,43,77,15,76,18,72] },
  { name: 'Late Checkout', family: 'DISPOSABLE', recipe: 'Direct flash · chalk highlight · coarse grain', filter: 'contrast(1.2) saturate(.82) sepia(.07) hue-rotate(-3deg) brightness(1.07)', iso: 800, values: [45,81,26,84,54,31,64,42,87] },
  { name: 'Expired Summer', family: 'EXPIRED', recipe: 'Faded dye · magenta drift · restless grain', filter: 'contrast(.82) saturate(.73) sepia(.18) hue-rotate(305deg) brightness(1.08)', iso: 400, values: [78,69,76,38,65,58,61,27,69] },
  { name: 'Blue Hour 35', family: 'CHROME', recipe: 'Dense blue · clean edge · quiet highlight', filter: 'contrast(1.08) saturate(.9) sepia(.04) hue-rotate(184deg) brightness(.94)', iso: 100, values: [48,27,18,67,21,62,79,15,83] }
];

let cleanup = () => {};

function showToast(text) {
  const toast = document.querySelector('[data-toast]');
  if (!toast) return;
  toast.textContent = text;
  gsap.killTweensOf(toast);
  gsap.timeline().set(toast, { display: 'block' }).fromTo(toast, { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .25 }).to(toast, { autoAlpha: 0, duration: .25, delay: 2, onComplete: () => toast.style.display = 'none' });
}

function initHome(container) {
  document.body.dataset.theme = 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#e9e7df');
  const intro = container.querySelector('.intro');
  const seen = sessionStorage.getItem('if-intro');

  if (intro) {
    if (seen || reduceMotion) intro.remove();
    else {
      sessionStorage.setItem('if-intro', '1');
      const count = intro.querySelector('.intro-count');
      const counter = { value: 0 };
      gsap.timeline({ onComplete: () => intro.remove() })
        .to(counter, { value: 3, duration: .75, snap: 'value', ease: 'steps(3)', onUpdate: () => count.textContent = String(counter.value).padStart(2, '0') })
        .fromTo('.intro-word span', { yPercent: 105 }, { yPercent: 0, stagger: .1, duration: .7, ease: 'power4.out' }, .3)
        .to('.shutter--top', { yPercent: -100, duration: .65, ease: 'power4.inOut' }, 1.15)
        .to('.shutter--bottom', { yPercent: 100, duration: .65, ease: 'power4.inOut' }, 1.15)
        .to(intro, { autoAlpha: 0, duration: .1 }, 1.75);
    }
  }

  if (!reduceMotion) {
    gsap.fromTo(container.querySelectorAll('.hero-line'), { yPercent: 108 }, { yPercent: 0, duration: 1.05, stagger: .09, ease: 'power4.out', delay: seen ? .1 : 1.65 });
    gsap.fromTo(container.querySelectorAll('.hero-kicker,.hero-foot,.hero-index'), { autoAlpha: 0 }, { autoAlpha: 1, duration: .7, stagger: .08, delay: seen ? .35 : 1.9 });
    gsap.to('.hero-line--a', { xPercent: -5, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: .7 } });
    gsap.to('.hero-line--b', { xPercent: 4, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: .7 } });
    gsap.fromTo('.frame-image', { scale: 1.08 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.feature-frame', start: 'top bottom', end: 'center center', scrub: .8 } });
    gsap.fromTo('.manifesto-copy', { yPercent: 18 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: '.manifesto', start: 'top 85%', end: 'center 58%', scrub: .8 } });
  }

  const scrollBtn = container.querySelector('[data-scroll-to-upload]');
  scrollBtn?.addEventListener('click', () => document.querySelector('#upload')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }));

  const zone = container.querySelector('[data-upload-zone]');
  const input = container.querySelector('[data-file-input]');
  const openPicker = () => input?.click();
  const receiveFile = (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 24 * 1024 * 1024) return alert('Please choose an image under 24 MB.');
    const reader = new FileReader();
    reader.onload = () => { try { sessionStorage.setItem('if-photo', reader.result); } catch { sessionStorage.setItem('if-photo', samplePhoto); } barba.go('/lab.html'); };
    reader.readAsDataURL(file);
  };
  zone?.addEventListener('click', openPicker);
  zone?.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); } });
  zone?.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('is-dragging'); });
  zone?.addEventListener('dragleave', () => zone.classList.remove('is-dragging'));
  zone?.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('is-dragging'); receiveFile(e.dataTransfer.files[0]); });
  input?.addEventListener('change', () => receiveFile(input.files[0]));
  container.querySelector('[data-demo-link]')?.addEventListener('click', () => sessionStorage.setItem('if-photo', samplePhoto));

  cleanup = () => ScrollTrigger.getAll().forEach(t => t.kill());
}

function buildControls(container, state, applyLook) {
  const labels = ['FILM', 'GRAIN', 'FADE', 'CONTRAST', 'WARMTH', 'COLOR SHIFT', 'SKIN', 'VIGNETTE', 'INTENSITY'];
  const list = container.querySelector('[data-control-list]');
  list.innerHTML = labels.map((label, i) => `<div class="control-row" data-control="${i}"><button class="lock ${state.locks[i] ? 'is-locked' : ''}" aria-label="${state.locks[i] ? 'Unlock' : 'Lock'} ${label}">${state.locks[i] ? '■' : '□'}</button><label for="range-${i}">${label}</label><input id="range-${i}" type="range" min="0" max="100" value="${state.look.values[i]}"/><output>${state.look.values[i]}</output></div>`).join('');
  list.querySelectorAll('.control-row').forEach((row, i) => {
    const range = row.querySelector('input'); const output = row.querySelector('output'); const lock = row.querySelector('.lock');
    range.addEventListener('input', () => { state.look.values[i] = +range.value; output.value = range.value; if (i === 8) container.querySelector('[data-photo]').style.opacity = .45 + range.value / 180; });
    lock.addEventListener('click', () => { state.locks[i] = !state.locks[i]; lock.classList.toggle('is-locked'); lock.textContent = state.locks[i] ? '■' : '□'; lock.setAttribute('aria-label', `${state.locks[i] ? 'Unlock' : 'Lock'} ${labels[i]}`); showToast(state.locks[i] ? `${label} LOCKED` : `${label} RELEASED`); });
  });
}

function initLab(container) {
  document.body.dataset.theme = 'darkroom';
  const photo = container.querySelector('[data-photo]');
  const original = container.querySelector('[data-original]');
  const stored = sessionStorage.getItem('if-photo') || samplePhoto;
  photo.src = original.src = stored;

  const state = { index: 0, frame: 1, look: structuredClone(looks[0]), locks: Array(9).fill(false), busy: false };
  const name = container.querySelector('[data-preset-name]');
  const recipe = container.querySelector('[data-recipe]');
  const family = container.querySelector('[data-family]');
  const frame = container.querySelector('[data-frame]');
  const iso = container.querySelector('[data-iso]');
  const grain = container.querySelector('.grain');
  const flash = container.querySelector('.exposure-flash');

  const render = (animate = true) => {
    const next = state.look;
    const commit = () => { name.textContent = next.name; recipe.textContent = next.recipe; family.textContent = next.family; frame.textContent = String(state.frame).padStart(2, '0'); iso.textContent = `ISO ${next.iso}`; photo.style.filter = next.filter; grain.style.opacity = (next.values[1] / 100 * .17).toFixed(2); };
    if (!animate || reduceMotion) { commit(); return; }
    state.busy = true;
    gsap.timeline({ onComplete: () => state.busy = false })
      .to(name, { yPercent: -120, duration: .28, ease: 'power3.in' })
      .to(photo, { x: -5, scale: 1.006, duration: .16, ease: 'power2.inOut' }, 0)
      .to(flash, { autoAlpha: .75, duration: .08 }, .12)
      .add(commit, .2)
      .set(name, { yPercent: 120 }, .2)
      .to(flash, { autoAlpha: 0, duration: .22 }, .2)
      .to(photo, { x: 0, scale: 1, duration: .38, ease: 'power3.out' }, .2)
      .to(name, { yPercent: 0, duration: .5, ease: 'power4.out' }, .25)
      .fromTo([recipe, family, frame], { autoAlpha: .35 }, { autoAlpha: 1, duration: .3 }, .25);
  };
  render(false);

  const chooseLook = (nearby = false) => {
    if (state.busy) return;
    const previous = state.look;
    state.index = nearby ? state.index : (state.index + 1 + Math.floor(Math.random() * (looks.length - 1))) % looks.length;
    const candidate = structuredClone(looks[state.index]);
    if (nearby) {
      candidate.name = ['First Light Again', 'Another Sunday', 'Same Roll, Later'][state.frame % 3];
      candidate.values = previous.values.map(v => Math.max(0, Math.min(100, v + Math.round(Math.random() * 12 - 6))));
    }
    state.locks.forEach((locked, i) => { if (locked) candidate.values[i] = previous.values[i]; });
    state.look = candidate; state.frame += 1; render(); buildControls(container, state, render);
  };

  container.querySelector('[data-reroll]').addEventListener('click', () => chooseLook(false));
  container.querySelector('[data-more]').addEventListener('click', () => chooseLook(true));

  const hold = container.querySelector('[data-original-hold]');
  const showOriginal = () => gsap.to(original, { autoAlpha: 1, duration: .18 });
  const hideOriginal = () => gsap.to(original, { autoAlpha: 0, duration: .28 });
  ['pointerdown','keydown'].forEach(type => hold.addEventListener(type, e => { if (type === 'keydown' && !['Enter',' '].includes(e.key)) return; showOriginal(); }));
  ['pointerup','pointerleave','keyup'].forEach(type => hold.addEventListener(type, hideOriginal));

  const panel = container.querySelector('[data-controls-panel]');
  const openPanel = () => {
    panel.setAttribute('aria-hidden', 'false');
    gsap.fromTo(panel, { transform: 'translateY(105%)' }, { transform: 'translateY(0%)', duration: .65, ease: 'power4.out', overwrite: true });
  };
  const closePanel = () => gsap.to(panel, { transform: 'translateY(105%)', duration: .5, ease: 'power3.inOut', overwrite: true, onComplete: () => panel.setAttribute('aria-hidden', 'true') });
  container.querySelector('[data-controls]').addEventListener('click', openPanel);
  container.querySelector('[data-close-controls]').addEventListener('click', closePanel);
  buildControls(container, state, render);

  const contact = container.querySelector('[data-contact]'); const grid = container.querySelector('[data-contact-grid]');
  container.querySelector('[data-six]').addEventListener('click', () => {
    grid.innerHTML = looks.map((look, i) => `<button class="contact-frame" data-look="${i}"><span class="mono">${String(i + 1).padStart(2,'0')}A</span><img src="${stored}" alt="${look.name} preview" style="filter:${look.filter}"><strong>${look.name}</strong><small>${look.family}</small></button>`).join('');
    contact.setAttribute('aria-hidden','false'); gsap.set(contact, { display: 'block' }); gsap.fromTo(contact, { autoAlpha: 0 }, { autoAlpha: 1, duration: .35 }); gsap.fromTo('.contact-frame', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .06, duration: .55, ease: 'power4.out' });
    grid.querySelectorAll('.contact-frame').forEach(button => button.addEventListener('click', () => { state.index = +button.dataset.look; state.look = structuredClone(looks[state.index]); state.frame += 1; render(false); closeContact(); }));
  });
  const closeContact = () => gsap.to(contact, { autoAlpha: 0, duration: .3, onComplete: () => { contact.style.display = 'none'; contact.setAttribute('aria-hidden','true'); } });
  container.querySelector('[data-close-contact]').addEventListener('click', closeContact);

  container.querySelector('[data-theme-toggle]').addEventListener('click', e => { const light = document.body.dataset.theme === 'lab-light'; document.body.dataset.theme = light ? 'darkroom' : 'lab-light'; e.currentTarget.textContent = light ? 'LIGHT' : 'DARKROOM'; });
  container.querySelector('[data-export]').addEventListener('click', () => {
    const xmp = `<?xpacket begin="﻿"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:PresetType="Normal" crs:Cluster="Infinite Film" crs:Name="${state.look.name}" crs:Contrast2012="${state.look.values[3]-50}" crs:Saturation="${state.look.values[8]-50}" crs:GrainAmount="${state.look.values[1]}"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([xmp], { type: 'application/rdf+xml' })); a.download = `Infinite Film — ${state.look.name}.xmp`; a.click(); URL.revokeObjectURL(a.href); showToast('XMP PRESET EXPORTED');
  });

  const key = e => { if (e.key.toLowerCase() === 'r' && !['INPUT','BUTTON'].includes(document.activeElement.tagName)) chooseLook(false); if (e.key === 'Escape') { closePanel(); closeContact(); } };
  window.addEventListener('keydown', key);
  if (!reduceMotion) gsap.fromTo('.lab-photo-wrap', { clipPath: 'inset(50% 0)' }, { clipPath: 'inset(0% 0)', duration: .85, ease: 'power4.inOut' });
  cleanup = () => window.removeEventListener('keydown', key);
}

barba.init({
  preventRunning: true,
  transitions: [{
    name: 'film-shutter',
    async leave({ current }) {
      cleanup();
      const curtain = document.querySelector('.page-transition');
      gsap.set(curtain, { display: 'grid', yPercent: 100 });
      await gsap.to(curtain, { yPercent: 0, duration: reduceMotion ? .01 : .48, ease: 'power4.inOut' });
      current.container.style.display = 'none';
    },
    async enter({ next }) {
      window.scrollTo(0,0);
      const curtain = document.querySelector('.page-transition');
      await gsap.to(curtain, { yPercent: -100, duration: reduceMotion ? .01 : .58, ease: 'power4.inOut', onComplete: () => gsap.set(curtain, { display: 'none', yPercent: 100 }) });
      initPage(next.container);
    }
  }]
});

function initPage(container) {
  if (container.dataset.barbaNamespace === 'home') initHome(container);
  if (container.dataset.barbaNamespace === 'lab') initLab(container);
}

initPage(document.querySelector('[data-barba="container"]'));
