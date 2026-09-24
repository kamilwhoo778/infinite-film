import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { motion } from 'motion/react';

const sentenceCase = value => value.charAt(0) + value.slice(1).toLowerCase();

function DevelopControls({ look, baseValues, locks, definitions, onChange, onCommit, onToggleLock, onResetValue }) {
  const [activeTab, setActiveTab] = useState('basic');
  const rootRef = useRef(null);
  const tabs = ['basic', 'film'];

  const focusTab = (tab, focus = true) => {
    setActiveTab(tab);
    if (focus) requestAnimationFrame(() => rootRef.current?.querySelector(`[data-panel-tab="${tab}"]`)?.focus());
  };

  return (
    <div className="develop-controls-react" ref={rootRef}>
      <div className="panel-tabs" role="tablist" aria-label="Adjustment groups">
        {tabs.map(tab => (
          <button key={tab} type="button" className={`panel-tab${activeTab === tab ? ' is-active' : ''}`} role="tab" aria-selected={activeTab === tab} aria-controls="control-list" tabIndex={activeTab === tab ? 0 : -1} data-panel-tab={tab} onClick={() => setActiveTab(tab)} onFocus={() => setActiveTab(tab)} onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 'basic' : event.key === 'End' ? 'film' : activeTab === 'basic' ? 'film' : 'basic';
            focusTab(next);
          }}>{sentenceCase(tab)}</button>
        ))}
      </div>
      <div className="control-list" id="control-list" role="tabpanel" aria-label={`${sentenceCase(activeTab)} adjustments`} data-control-list>
        {definitions.map(({ label, tab, format, min = 0, max = 100, step = 1 }, index) => {
          const value = look.values[index];
          const locked = Boolean(locks[index]);
          const modified = value !== baseValues[index];
          const inputId = `develop-control-${index}`;
          return (
            <motion.div key={label} className={`control-row${modified ? ' is-modified' : ''}`} data-control={index} data-tab={tab} hidden={tab !== activeTab} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .16 }}>
              <div className="control-row__top">
                <button type="button" className={`lock${locked ? ' is-locked' : ''}`} aria-label={`${locked ? 'Unlock' : 'Lock'} ${sentenceCase(label)}`} aria-pressed={locked} onClick={() => onToggleLock(index)}>{locked ? 'Locked' : 'Lock'}</button>
                <label htmlFor={inputId}>{sentenceCase(label)}</label>
                <output htmlFor={inputId}>{format(value)}</output>
              </div>
              <input id={inputId} type="range" min={min} max={max} step={step} value={value} aria-valuetext={format(value)} onChange={event => onChange(index, Number(event.target.value))} onPointerUp={() => onCommit()} onKeyUp={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) onCommit(); }} onDoubleClick={() => onResetValue(index)} />
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function mountDevelopControls(element, props) {
  if (!element) return { update() {}, destroy() {} };
  const root = createRoot(element);
  root.render(<DevelopControls {...props} />);
  return {
    update(nextProps) { root.render(<DevelopControls {...nextProps} />); },
    destroy() { root.unmount(); }
  };
}
