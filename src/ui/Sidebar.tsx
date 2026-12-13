import { useRef } from 'react';
import { CATEGORIES, type FontEntry } from '../fonts';
import { PRINTERS } from '../geometry/printers';
import { MARQUEE_PRESET, type DesignParams } from '../geometry/types';
import type { Settings } from '../state/settings';
import { ParamRow } from './ParamRow';
import logoUrl from '../assets/logo-full.png';
import { LED_PRESETS, SOLID_FINISHES, WOOD_FINISHES, type Finish } from './materials';


interface Props {
  settings: Settings;
  fonts: FontEntry[];
  onChange: (patch: Partial<Settings>) => void;
  onParam: (patch: Partial<DesignParams>) => void;
  onUpload: (file: File) => void;
}

export function Sidebar({ settings, fonts, onChange, onParam, onUpload }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const p = settings.params;
  const printer = PRINTERS.find((x) => x.id === settings.printerId) ?? PRINTERS[0];
  const lines = settings.text.split('\n').length;
  const wallLines = p.wall / printer.lineWidth;

  return (
    <aside className="panel sidebar">
      <header className="panel-title">
        <img className="brand-logo" src={logoUrl} alt="Afiq" />
        <div className="brand-text">
          <h1>Name Light Studio</h1>
          <p>LED name sign designer</p>
        </div>
      </header>

      <div className="panel-scroll">
        <section data-tab="name">
          <h2>Name</h2>
          <div className="group">
            <div className="row">
              <textarea
                className="name-input"
                value={settings.text}
                rows={2}
                spellCheck={false}
                placeholder="Type a name"
                onChange={(e) => onChange({ text: e.target.value.split('\n').slice(0, 2).join('\n') })}
              />
            </div>
            <div className="row caption">{lines < 2 ? 'Press Return for a second line.' : 'Two lines, the maximum.'}</div>
          </div>
        </section>

        <section data-tab="name">
          <h2>Font</h2>
          <div className="group font-list">
            {CATEGORIES.map((cat) => {
              const list = fonts.filter((f) => f.category === cat);
              if (!list.length) return null;
              return (
                <div key={cat}>
                  <div className="font-cat">{cat}</div>
                  {list.map((f) => (
                    <button
                      key={f.id}
                      className={`font-row ${f.id === settings.fontId ? 'selected' : ''}`}
                      onClick={() => onChange({ fontId: f.id })}
                    >
                      <span className="font-sample" style={{ fontFamily: `'${f.cssFamily}', var(--font)` }}>
                        {f.name}
                      </span>
                      <span className="font-style">{f.style}</span>
                    </button>
                  ))}
                </div>
              );
            })}
            <button className="font-add" onClick={() => fileRef.current?.click()}>
              <span className="plus">+</span> Add Font…
              <span className="font-style">.ttf .otf .woff</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".ttf,.otf,.woff,font/ttf,font/otf,font/woff"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUpload(file);
                e.target.value = '';
              }}
            />
          </div>
        </section>

        <section data-tab="shape">
          <h2>Size</h2>
          <div className="group">
            <ParamRow label="Letter height" hint="Cap height of the lit face (height of a capital H). The outer shell adds the wall on each side." value={p.letterHeight} min={40} max={400} step={1} onChange={(v) => onParam({ letterHeight: v })} />
            <ParamRow label="Depth" hint="Shell thickness from back to front." value={p.depth} min={15} max={120} step={1} onChange={(v) => onParam({ depth: v })} />
            <ParamRow label="Wall thickness" value={p.wall} min={0.8} max={6} step={0.01} onChange={(v) => onParam({ wall: v })} />
            <div className="row caption">
              ≈ {wallLines.toFixed(1)} lines at {printer.lineWidth} mm.{' '}
              {Math.abs(wallLines - Math.round(wallLines)) > 0.15 && (
                <button className="link" onClick={() => onParam({ wall: +(Math.round(wallLines) * printer.lineWidth).toFixed(2) })}>
                  Snap to {(Math.round(wallLines) * printer.lineWidth).toFixed(2)} mm
                </button>
              )}
            </div>
            <ParamRow label="Back thickness" value={p.back} min={0.8} max={6} step={0.1} onChange={(v) => onParam({ back: v })} />
          </div>
        </section>

        <section data-tab="shape">
          <h2>Layout</h2>
          <div className="group">
            <ParamRow label="Letter spacing" hint="Extra gap added to the font's own spacing. Negative values pull letters together." value={p.letterSpacing} min={-30} max={60} step={0.5} onChange={(v) => onParam({ letterSpacing: v })} />
            {lines > 1 && (
              <ParamRow label="Line gap" value={p.lineSpacing} min={0} max={120} step={1} onChange={(v) => onParam({ lineSpacing: v })} />
            )}
          </div>
        </section>

        <section data-tab="shape">
          <h2>Shape &amp; joining</h2>
          <div className="group">
            <div className="row">
              <button
                className="btn glass wide preset-btn"
                onClick={() => onChange({ fontId: 'fredoka-bold', params: { ...p, ...MARQUEE_PRESET } })}
              >
                Use my Marquee model
              </button>
              <div className="caption preset-note">Fredoka Bold, 10 mm rounded border, letters joined and stepped 10 mm back, 20 mm deep white cups. Measured from your Fusion file.</div>
            </div>
            <ParamRow label="Border width" hint="Thick rounded outline around each letter, like a sticker edge. 0 keeps the thin wall that follows the letter." value={p.border} min={0} max={25} step={0.5} onChange={(v) => onParam({ border: v })} />
            {p.border > p.wall && (
              <ParamRow label="Inside corner radius" hint="Rounds the inside corners of the border, where it bends around the letter." value={p.borderSmooth} min={0} max={12} step={0.5} onChange={(v) => onParam({ borderSmooth: v })} />
            )}
            <ParamRow label="Round letter corners" hint="Rounds the sharp outside corners of the letters themselves. Works with any font. 0 keeps the font as drawn." value={p.cornerRadius} min={0} max={12} step={0.5} onChange={(v) => onParam({ cornerRadius: v })} />
            <div className="row inline">
              <label>Attach letters</label>
              <Switch on={p.attach} onChange={(v) => onParam({ attach: v })} />
            </div>
            {p.attach && (
              <>
                <ParamRow label="Step back per letter" hint="Each letter sits this far behind the one before it, so the name looks layered. 0 keeps every letter flush." value={p.stepBack} min={0} max={25} step={0.5} onChange={(v) => onParam({ stepBack: v })} />
                <ParamRow label="Wire channel width" hint="Opening through the shared wall so one LED strip can run into the next letter. 0 = no channel." value={p.wireWidth} min={0} max={30} step={0.5} onChange={(v) => onParam({ wireWidth: v })} />
                <ParamRow label="Wire channel height" value={p.wireHeight} min={4} max={30} step={0.5} onChange={(v) => onParam({ wireHeight: v })} />
              </>
            )}
            <div className="row caption">
              {p.attach
                ? 'Each letter is cut where the letter before it sits, then tucks behind it. Parts print separately and glue together.'
                : 'Letters stand apart. If borders touch, turn on Attach letters.'}
            </div>
          </div>
        </section>

        <section data-tab="shape">
          <h2>Diffuser &amp; lip</h2>
          <div className="group">
            <ParamRow label="Lip width" hint="Ledge inside the wall that the diffuser rests on. 0 removes it." value={p.lipWidth} min={0} max={6} step={0.1} onChange={(v) => onParam({ lipWidth: v })} />
            <ParamRow label="Face recess" hint="How far the white face sits inside the letter, measured from the shell's front edge." value={p.faceRecess} min={0} max={30} step={0.5} onChange={(v) => onParam({ faceRecess: v })} />
            <ParamRow label="Rim height" hint="How tall the white cup wall rises above the face. Capped at the face recess, which brings the rim up to the front edge." value={p.rimHeight} min={0} max={30} step={0.5} onChange={(v) => onParam({ rimHeight: v })} />
            <ParamRow label="White rim wall" hint="Wall of the diffuser cup that rises from the face to the front edge. This is the white band you see inside the letter. 0 = flat plate only." value={p.rimWall} min={0} max={3} step={0.01} onChange={(v) => onParam({ rimWall: v })} />
            <ParamRow label="Diffuser thickness" value={p.diffuserThickness} min={0.4} max={4} step={0.1} onChange={(v) => onParam({ diffuserThickness: v })} />
            <ParamRow label="Fit tolerance" hint="Gap between the diffuser edge and the wall, per side." value={p.tolerance} min={0} max={1} step={0.05} onChange={(v) => onParam({ tolerance: v })} />
            <div className="row caption">
              {p.rimWall > 0
                ? `Diffuser is a cup ${(Math.min(p.rimHeight, p.faceRecess) + p.diffuserThickness).toFixed(1)} mm tall. Print it face down, rim up. Rim = ${(p.rimWall / printer.lineWidth).toFixed(1)} lines.`
                : `Flat plate, face sits ${p.faceRecess.toFixed(1)} mm inside.`}
            </div>
            <div className="row inline">
              <label>Show diffusers</label>
              <Switch on={settings.showDiffusers} onChange={(v) => onChange({ showDiffusers: v })} />
            </div>
          </div>
        </section>

        <section data-tab="light">
          <h2>Shell finish</h2>
          <div className="group">
            <SwatchRow title="Solid" list={SOLID_FINISHES} value={settings.shellColor} onPick={(hex) => onChange({ shellColor: hex })} custom />
            <SwatchRow title="Wood" list={WOOD_FINISHES} value={settings.shellColor} onPick={(hex) => onChange({ shellColor: hex })} />
          </div>
        </section>

        <section data-tab="light">
          <h2>LED</h2>
          <div className="group">
            <SwatchRow title="Colour" list={LED_PRESETS} value={settings.ledColor} onPick={(hex) => onChange({ ledColor: hex, ledOn: true })} custom glow />
            <div className="row inline">
              <label>Power</label>
              <Switch on={settings.ledOn} onChange={(v) => onChange({ ledOn: v })} />
            </div>
            <ParamRow label="Glow" value={settings.glow} min={0.2} max={2} step={0.05} unit="×" onChange={(v) => onChange({ glow: v, ledOn: true })} />
          </div>
        </section>

        <section data-tab="parts">
          <h2>Printer</h2>
          <div className="group">
            <div className="row inline">
              <label>Model</label>
              <select className="popup" value={settings.printerId} onChange={(e) => onChange({ printerId: e.target.value })}>
                {PRINTERS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
            <ParamRow label="Safety margin" hint="Space kept free at each bed edge for brim, skirt and purge." value={settings.bedMargin} min={0} max={20} step={0.5} onChange={(v) => onChange({ bedMargin: v })} />
          </div>
        </section>

        <section data-tab="parts">
          <h2>Quality</h2>
          <div className="group">
            <ParamRow label="Curve tolerance" hint="Maximum deviation from the true font curve. Lower is smoother and heavier." value={p.curveTolerance} min={0.005} max={0.2} step={0.005} onChange={(v) => onParam({ curveTolerance: v })} />
          </div>
        </section>
        <section data-tab="parts">
          <h2>Interface</h2>
          <div className="group">
            <div className="row inline">
              <label>Appearance</label>
              <div className="segmented small">
                {(['light', 'dark', 'auto'] as const).map((t) => (
                  <button key={t} className={settings.theme === t ? 'on' : ''} onClick={() => onChange({ theme: t })}>
                    {t === 'auto' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}

function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}

function SwatchRow({ title, list, value, onPick, custom, glow }: { title: string; list: Finish[]; value: string; onPick: (hex: string) => void; custom?: boolean; glow?: boolean }) {
  return (
    <div className="row swatch-row">
      <div className="swatch-title">{title}</div>
      <div className="swatches">
        {list.map((s) => (
          <button
            key={s.hex}
            title={s.name}
            className={`swatch ${s.wood ? 'wood' : ''} ${glow ? 'glow' : ''} ${value.toLowerCase() === s.hex ? 'on' : ''}`}
            style={{ ['--c' as any]: s.hex }}
            onClick={() => onPick(s.hex)}
          />
        ))}
        {custom && (
          <label className="swatch custom" title="Custom colour">
            <input type="color" value={value} onChange={(e) => onPick(e.target.value)} />
          </label>
        )}
      </div>
    </div>
  );
}
