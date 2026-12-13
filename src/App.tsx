import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUNDLED_FONTS, fetchFontBuffer, registerCssFont, type FontEntry } from './fonts';
import { GeometryClient, type Progress } from './geometry/client';
import { PRINTERS, fitOnBed, type FitResult } from './geometry/printers';
import type { BuildResult, DesignParams } from './geometry/types';
import { loadSettings, saveSettings, type Settings } from './state/settings';
import { downloadPartStl, downloadZip } from './ui/exporters';
import { Inspector } from './ui/Inspector';
import { Preview, type ViewMode } from './ui/Preview';
import { PreviewBoundary } from './ui/PreviewBoundary';
import { Sidebar } from './ui/Sidebar';
import { TransmutationLoader } from './ui/TransmutationLoader';
import logoUrl from './assets/logo-full.png';

type MobileTab = 'name' | 'shape' | 'light' | 'parts';
const TAB_TITLES: Record<MobileTab, string> = { name: 'Name', shape: 'Shape', light: 'Light', parts: 'Parts' };

/** True on phone-sized screens; the app switches to the tab-bar layout there. */
function useIsMobile(query = '(max-width: 760px)') {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [fonts, setFonts] = useState<FontEntry[]>(BUNDLED_FONTS);
  const [result, setResult] = useState<BuildResult | null>(null);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('sign');
  const isMobile = useIsMobile();
  const [tab, setTab] = useState<MobileTab>('shape');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  const client = useMemo(() => new GeometryClient(), []);
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    client.onProgress = setProgress;
    return () => {
      client.onProgress = null;
    };
  }, [client]);

  // Loader: shows while building and stays at least 1 s so the animation never flickers.
  const MIN_LOADER_MS = 1000;
  const [loaderOn, setLoaderOn] = useState(true);
  const loaderShownAt = useRef(performance.now());
  const loaderHolding = useRef(true);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const showLoader = () => {
    clearTimeout(hideTimer.current);
    if (!loaderHolding.current) loaderShownAt.current = performance.now();
    loaderHolding.current = true;
    setLoaderOn(true);
  };
  const hideLoaderSoon = () => {
    const wait = Math.max(0, MIN_LOADER_MS - (performance.now() - loaderShownAt.current));
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      loaderHolding.current = false;
      setLoaderOn(false);
    }, wait);
  };
  // Opening intro: the circle plays for 5 s on page open, with a bar that fills over the same time.
  const INTRO_MS = 5000;
  // performance.now() counts from page open, so 0 means "the moment the link opened".
  const introStart = useRef(0);
  const [introDone, setIntroDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setIntroDone(true), Math.max(0, INTRO_MS - (performance.now() - introStart.current)));
    return () => clearTimeout(t);
  }, []);
  const fontLoads = useRef(new Map<string, Promise<void>>());

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => {
    document.documentElement.dataset.appearance = settings.theme;
  }, [settings.theme]);
  useEffect(() => {
    fonts.forEach(registerCssFont);
  }, [fonts]);

  const font = fonts.find((f) => f.id === settings.fontId) ?? fonts[0];
  const printer = PRINTERS.find((p) => p.id === settings.printerId) ?? PRINTERS[0];

  const ensureFont = useCallback(
    (entry: FontEntry) => {
      let p = fontLoads.current.get(entry.id);
      if (!p) {
        p = fetchFontBuffer(entry).then((buf) => client.loadFont(entry.id, buf));
        p.catch(() => fontLoads.current.delete(entry.id));
        fontLoads.current.set(entry.id, p);
      }
      return p;
    },
    [client],
  );

  // Rebuild whenever text, font or geometry params change.
  useEffect(() => {
    let live = true;
    setBuilding(true);
    setProgress(null);
    showLoader();
    (async () => {
      try {
        await ensureFont(font);
        const r = await client.build({ fontId: font.id, text: settings.text, params: settings.params });
        if (!live) return;
        setResult(r);
        setError(null);
        setBuilding(false);
        hideLoaderSoon();
      } catch (e) {
        if (!live || (e as Error).message === 'superseded') return;
        setError((e as Error).message);
        setBuilding(false);
        hideLoaderSoon();
      }
    })();
    return () => {
      live = false;
    };
  }, [client, ensureFont, font, settings.text, settings.params]);


  const parts = result?.parts ?? [];
  useEffect(() => {
    if (!parts.find((p) => p.id === selectedId)) setSelectedId(parts[0]?.id ?? null);
  }, [parts, selectedId]);

  const fits = useMemo(() => {
    const m = new Map<string, FitResult>();
    for (const p of parts) m.set(p.id, fitOnBed(p.hull, p.size[2], printer, settings.bedMargin));
    return m;
  }, [parts, printer, settings.bedMargin]);

  const patch = (s: Partial<Settings>) => setSettings((prev) => ({ ...prev, ...s }));
  const patchParam = (p: Partial<DesignParams>) => setSettings((prev) => ({ ...prev, params: { ...prev.params, ...p } }));

  const onUpload = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const id = `upload-${file.name.replace(/\W+/g, '-')}-${buffer.byteLength}`;
    const entry: FontEntry = {
      id,
      name: file.name.replace(/\.(ttf|otf|woff)$/i, ''),
      style: file.name.split('.').pop()!.toUpperCase(),
      category: 'My Fonts',
      buffer,
      cssFamily: `nls-${id}`,
    };
    try {
      await ensureFont(entry);
      setFonts((prev) => [...prev.filter((f) => f.id !== id), entry]);
      patch({ fontId: id });
    } catch (e) {
      setError(`${file.name}: ${(e as Error).message}. WOFF2 is not supported, use TTF or OTF.`);
    }
  };

  // Overall sign dimensions for the HUD
  const overall = useMemo(() => {
    if (!parts.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = 0;
    for (const p of parts) {
      if (p.kind !== 'shell') continue;
      minX = Math.min(minX, p.offset[0]);
      minY = Math.min(minY, p.offset[1]);
      maxX = Math.max(maxX, p.offset[0] + p.size[0]);
      maxY = Math.max(maxY, p.offset[1] + p.size[1]);
      maxZ = Math.max(maxZ, p.size[2]);
    }
    return [maxX - minX, maxY - minY, maxZ];
  }, [parts]);

  const tooBig = parts.filter((p) => {
    const f = fits.get(p.id);
    return f && (!f.fits || f.overZ > 0);
  }).length;

  const selIndex = Math.max(0, parts.findIndex((p) => p.id === selectedId));
  const selPart = parts[selIndex];
  const selFit = selPart ? fits.get(selPart.id) : undefined;
  const step = (d: number) => parts.length && setSelectedId(parts[(selIndex + d + parts.length) % parts.length].id);

  // Re-frame the camera when the name, font, or line count changes, not on every slider tick.
  const fitKey = `${settings.text}|${font.id}|${parts.length}|${overall ? overall.map((v) => Math.round(v / 60)).join('x') : ''}|${mode === 'bed' ? selPart?.id : ''}`;

  const exportZip = async () => {
    setZipBusy(true);
    try {
      await downloadZip(settings.text, parts, settings.params, `${font.name} ${font.style}`, printer.name);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setZipBusy(false);
    }
  };
  const sidebar = <Sidebar settings={settings} fonts={fonts} onChange={patch} onParam={patchParam} onUpload={onUpload} />;
  const inspector = (
    <Inspector
        parts={parts}
        fits={fits}
        printer={printer}
        warnings={result?.warnings ?? []}
        selectedId={selectedId}
        fontFamily={font.cssFamily}
        onSelect={(id) => setSelectedId(id)}
        onDownload={(p, i) => downloadPartStl(settings.text, p, i).catch((e) => setError((e as Error).message))}
        zipBusy={zipBusy}
        onZip={exportZip}
      />
  );

  return (
    <div className={`app ${mode === 'sign' && settings.lighting === 'night' ? 'night' : ''} ${isMobile ? 'mobile' : ''}`} data-tab={isMobile ? tab : undefined}>
      {isMobile && (
        <header className="m-header">
          <img className="m-logo" src={logoUrl} alt="Afiq" />
          <button className="m-round" aria-label="Export all parts as a ZIP" disabled={zipBusy || !parts.length} onClick={exportZip}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
            </svg>
          </button>
        </header>
      )}
      {isMobile && <h1 className="m-title">{TAB_TITLES[tab]}</h1>}
      <div className="preview-host">
      <PreviewBoundary>
      <Preview
        parts={parts}
        fits={fits}
        printer={printer}
        margin={settings.bedMargin}
        mode={mode}
        lighting={settings.lighting}
        ledOn={settings.ledOn}
        ledColor={settings.ledColor}
        glow={settings.glow}
        showDiffusers={settings.showDiffusers}
        selectedId={selectedId}
        shellColor={settings.shellColor}
        fitKey={fitKey}
        onSelect={setSelectedId}
      />
      </PreviewBoundary>
      </div>

      {!isMobile && sidebar}

      <TransmutationLoader
        visible={loaderOn || !result || !introDone}
        progress={progress}
        label={!result && !progress ? 'Starting the engine…' : undefined}
        intro={introDone ? null : { start: introStart.current, duration: INTRO_MS, ready: !!result }}
      />

      <div className="toolbar">
        <div className="segmented" role="tablist">
          <button className={mode === 'sign' ? 'on' : ''} onClick={() => setMode('sign')}>
            Sign
          </button>
          <button className={mode === 'bed' ? 'on' : ''} onClick={() => setMode('bed')}>
            <span className="long">Print </span>Bed
          </button>
        </div>
        <div className={`segmented ${mode === 'bed' ? 'disabled' : ''}`} title={mode === 'bed' ? 'Lighting applies to the Sign view' : ''}>
          <button className={settings.lighting === 'day' ? 'on' : ''} onClick={() => patch({ lighting: 'day' })} disabled={mode === 'bed'}>
            Day
          </button>
          <button className={settings.lighting === 'night' ? 'on' : ''} onClick={() => patch({ lighting: 'night', ledOn: true })} disabled={mode === 'bed'}>
            Night
          </button>
        </div>
        <button
          className={`led-toggle ${settings.ledOn ? 'on' : ''}`}
          disabled={mode === 'bed'}
          onClick={() => patch({ ledOn: !settings.ledOn })}
          title={settings.ledOn ? 'Turn LEDs off' : 'Turn LEDs on'}
          aria-pressed={settings.ledOn}
          style={{ ['--led' as any]: settings.ledColor }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M8 1.8v5.4M4.4 4a5.4 5.4 0 1 0 7.2 0" />
          </svg>
          LED {settings.ledOn ? 'On' : 'Off'}
        </button>
        <div className={`build-state ${building ? 'busy' : ''}`}>
          {building ? <span className="spinner" /> : <span className="dot" />}
          {building ? 'Building…' : result ? `${parts.length} parts · ${(result.ms / 1000).toFixed(2)} s` : 'Starting engine…'}
        </div>
      </div>

      <div className="hud">
        {mode === 'sign' && overall && (
          <div className="hud-pill">
            <span>
              Sign {overall[0].toFixed(0)} × {overall[1].toFixed(0)} × {overall[2].toFixed(0)} mm
            </span>
            <span className="sep" />
            <span className={tooBig ? 'bad' : 'ok'}>
              <i className="fit-dot inline" data-ok={!tooBig} />
              {tooBig ? `${tooBig} part${tooBig > 1 ? 's' : ''} too large for ${printer.name}` : `Every letter fits ${printer.name}`}
            </span>
          </div>
        )}
        {mode === 'bed' && selPart && selFit && (
          <div className="hud-pill">
            <button className="hud-btn" onClick={() => step(-1)} aria-label="Previous part">
              ‹
            </button>
            <span>
              Plate {selIndex + 1} of {parts.length} · <strong>{selPart.label}</strong>
            </span>
            <span className="sep" />
            <span>
              {selFit.footprint[0].toFixed(0)} × {selFit.footprint[1].toFixed(0)} × {selPart.size[2] < 10 ? selPart.size[2].toFixed(1) : selPart.size[2].toFixed(0)} mm
            </span>
            <span className="sep" />
            <span className={selFit.fits && !selFit.overZ ? 'ok' : 'bad'}>
              {selFit.fits && !selFit.overZ
                ? selFit.angleDeg
                  ? `Fits when rotated ${selFit.angleDeg}°`
                  : 'Fits'
                : `Too large by ${Math.max(selFit.overX, selFit.overY, selFit.overZ).toFixed(0)} mm`}
            </span>
            <button className="hud-btn" onClick={() => step(1)} aria-label="Next part">
              ›
            </button>
          </div>
        )}
        {error && <div className="hud-pill bad">{error}</div>}
      </div>

      {isMobile ? (
        <main className="m-scroll">
          {sidebar}
          {tab === 'parts' && inspector}
        </main>
      ) : (
        inspector
      )}

      {isMobile && (
        <nav className="m-tabbar" aria-label="Sections">
          {(['name', 'shape', 'light', 'parts'] as MobileTab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              <TabIcon tab={t} />
              <span>{TAB_TITLES[t]}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

function TabIcon({ tab }: { tab: MobileTab }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (tab) {
    case 'name':
      return (
        <svg {...common}>
          <path d="M4 20h4L19 9l-4-4L4 16z" />
        </svg>
      );
    case 'shape':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="13" height="14" rx="4" />
          <rect x="9" y="8" width="12" height="11" rx="4" />
        </svg>
      );
    case 'light':
      return (
        <svg {...common}>
          <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10" />
        </svg>
      );
  }
}
