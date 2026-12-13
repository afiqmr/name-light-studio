import { useState } from 'react';
import type { FitResult } from '../geometry/printers';
import type { BuildWarning, PartMesh, PrinterProfile } from '../geometry/types';

interface Props {
  parts: PartMesh[];
  fits: Map<string, FitResult>;
  printer: PrinterProfile;
  warnings: BuildWarning[];
  selectedId: string | null;
  fontFamily: string;
  onSelect: (id: string) => void;
  onDownload: (part: PartMesh, index: number) => void;
  onZip: () => void;
  zipBusy: boolean;
}

export function Inspector({ parts, fits, printer, warnings, selectedId, fontFamily, onSelect, onDownload, onZip, zipBusy }: Props) {
  const [showLimits, setShowLimits] = useState(true);
  const tooBig = parts.filter((p) => {
    const f = fits.get(p.id);
    return f && (!f.fits || f.overZ > 0);
  });

  return (
    <aside className="panel inspector">
      <div className="panel-scroll">
        <section data-tab="parts">
          <h2>
            Parts <span className="count">{parts.length}</span>
          </h2>
          <div className="group parts">
            {parts.length === 0 && <div className="row caption">Type a name to generate parts.</div>}
            {parts.map((p, i) => {
              const f = fits.get(p.id);
              const ok = f && f.fits && f.overZ === 0;
              return (
                <div key={p.id} className={`part-row ${p.id === selectedId ? 'selected' : ''}`} onClick={() => onSelect(p.id)}>
                  <div className={`glyph ${p.kind}`} style={{ fontFamily: `'${fontFamily}', var(--font)` }}>
                    {p.char}
                  </div>
                  <div className="part-meta">
                    <div className="part-name">
                      {p.label}
                      {!p.manifold && <span className="tag bad">Not watertight</span>}
                    </div>
                    <div className="part-dims">
                      {p.size.map((v) => v.toFixed(1)).join(' × ')} mm{p.kind === 'diffuser' ? ' · face down' : ' · back down'}
                    </div>
                  </div>
                  <span className={`fit-dot ${ok ? 'ok' : 'bad'}`} title={ok ? `Fits ${printer.name}` : `Too large for ${printer.name}`} />
                  <button
                    className="icon-btn"
                    title="Download STL"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDownload(p, i);
                    }}
                  >
                    <DownloadIcon />
                  </button>
                </div>
              );
            })}
          </div>
          <button className="btn primary wide" disabled={!parts.length || zipBusy} onClick={onZip}>
            {zipBusy ? 'Packing…' : `Export All Parts (.zip)`}
          </button>
        </section>

        <section data-tab="parts">
          <h2>{printer.name}</h2>
          <div className="group">
            <div className={`row status ${tooBig.length ? 'bad' : 'ok'}`}>
              <span className="status-icon">{tooBig.length ? '!' : '✓'}</span>
              <div>
                {tooBig.length === 0 ? (
                  <>
                    <strong>All parts fit the bed.</strong>
                    <div className="caption">Usable area {printer.bed.x} × {printer.bed.y} mm minus margin.</div>
                  </>
                ) : (
                  <>
                    <strong>
                      {tooBig.length} part{tooBig.length > 1 ? 's' : ''} too large
                    </strong>
                    <div className="caption">
                      {tooBig
                        .map((p) => {
                          const f = fits.get(p.id)!;
                          const o = [f.overX >= 0.5 && `${f.overX.toFixed(0)} mm on X`, f.overY >= 0.5 && `${f.overY.toFixed(0)} mm on Y`, f.overZ >= 0.5 && `${f.overZ.toFixed(0)} mm on Z`].filter(Boolean).join(', ') || 'under 1 mm';
                          return `${p.char}: over by ${o}`;
                        })
                        .join(' · ')}
                    </div>
                  </>
                )}
              </div>
            </div>
            <button className="row disclosure" onClick={() => setShowLimits(!showLimits)}>
              <span className={`chev ${showLimits ? 'open' : ''}`}>›</span> Printer limits
            </button>
            {showLimits && (
              <ul className="row limits">
                {printer.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {warnings.length > 0 && (
          <section data-tab="parts">
            <h2>Warnings</h2>
            <div className="group">
              {warnings.map((w, i) => (
                <div key={i} className={`row warning ${w.level}`}>
                  {w.message}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 2.5v8M4.5 7.5 8 11l3.5-3.5M3 13.5h10" />
    </svg>
  );
}
