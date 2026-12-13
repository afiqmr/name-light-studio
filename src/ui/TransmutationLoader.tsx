// Original alchemy-style transmutation circle used as the build loader.
// Rings turn in opposite directions, the hexagram and inner seals draw
// themselves, and five dots orbit with staggered easing like a system spinner.

import { useEffect, useState } from 'react';
import type { Progress } from '../geometry/client';

const deg = (a: number) => (a * Math.PI) / 180;
const pt = (r: number, a: number) => `${(r * Math.cos(deg(a))).toFixed(2)},${(r * Math.sin(deg(a))).toFixed(2)}`;
const tri = (r: number, start: number) => `M${pt(r, start)} L${pt(r, start + 120)} L${pt(r, start + 240)} Z`;

const TICKS = Array.from({ length: 72 }, (_, i) => i * 5);
const NODES = [-90, -30, 30, 90, 150, 210];

/** Small seals drawn inside the six node circles. */
function Seal({ kind }: { kind: number }) {
  switch (kind % 4) {
    case 0:
      return <circle r="2.2" />;
    case 1:
      return <path d="M-3,0 H3 M0,-3 V3" />;
    case 2:
      return <path d="M1.5,-3 A3.2,3.2 0 1 0 1.5,3 A2.4,2.4 0 1 1 1.5,-3 Z" />;
    default:
      return <path d="M0,-3 L2.8,2 H-2.8 Z" />;
  }
}

export interface IntroTiming {
  start: number;
  duration: number;
  /** True once the first build has finished. */
  ready: boolean;
}

/** Fraction of the intro elapsed, updated every frame while the intro runs. */
function useIntroClock(intro: IntroTiming | null) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!intro) return;
    let raf = 0;
    const tick = () => {
      const f = Math.min(1, (performance.now() - intro.start) / intro.duration);
      setT(f);
      if (f < 1) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [intro?.start, intro?.duration]);
  return t;
}

export function TransmutationLoader({
  visible,
  progress,
  label,
  intro = null,
}: {
  visible: boolean;
  progress: Progress | null;
  label?: string;
  intro?: IntroTiming | null;
}) {
  const total = progress?.total ?? 0;
  const done = progress?.done ?? 0;
  const buildPct = total ? Math.min(1, done / total) : 0;
  const t = useIntroClock(intro);
  // During the intro the bar follows the clock, but holds at 95 % until the sign is really built.
  const pct = intro ? Math.min(t, intro.ready ? 1 : 0.95) : buildPct;
  const buildStatus =
    label ??
    (total === 0
      ? 'Preparing…'
      : done >= total
        ? 'Transmutation complete'
        : `Transmuting “${progress!.char}” · ${done + 1} of ${total}`);
  // Keep the full-window intro layout until the fade-out has finished, so nothing jumps.
  const [introLayout, setIntroLayout] = useState(!!intro);
  useEffect(() => {
    if (intro) setIntroLayout(true);
    else if (introLayout) {
      const t = setTimeout(() => setIntroLayout(false), 700);
      return () => clearTimeout(t);
    }
  }, [!!intro]);
  const status = intro && intro.ready ? (pct >= 1 ? 'Opening the studio' : 'Transmutation complete') : buildStatus;

  return (
    <div className={`loader ${visible ? 'on' : ''} ${introLayout ? 'intro' : ''}`} aria-hidden={!visible} role="status">
      <div className="loader-disc">
        <svg className="tcircle" viewBox="-110 -110 220 220" width="500" height="500">
          <defs>
            <path id="tc-text" d="M0,-79 A79,79 0 1 1 0,79 A79,79 0 1 1 0,-79" />
            <filter id="tc-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.2" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g filter="url(#tc-glow)">
            {/* outer ring with ticks and motto, turning clockwise */}
            <g className="tc-spin-slow">
              <circle r="97" className="tc-thin" />
              <circle r="89" />
              {TICKS.map((a) => (
                <line key={a} x1={89 * Math.cos(deg(a))} y1={89 * Math.sin(deg(a))} x2={(a % 30 ? 93 : 96) * Math.cos(deg(a))} y2={(a % 30 ? 93 : 96) * Math.sin(deg(a))} className="tc-thin" />
              ))}
              <text className="tc-text">
                <textPath href="#tc-text" startOffset="0">
                  LUX EX TENEBRIS ✦ SOLVE ET COAGULA ✦ IGNIS ✦ AQUA ✦ AER ✦ TERRA ✦
                </textPath>
              </text>
              <circle r="71" />
            </g>

            {/* hexagram and node seals, turning the other way */}
            <g className="tc-spin-rev">
              <path d={tri(71, -90)} className="tc-ghost" />
              <path d={tri(71, 90)} className="tc-ghost" />
              <path d={tri(71, -90)} pathLength={1} className="tc-draw" />
              <path d={tri(71, 90)} pathLength={1} className="tc-draw d2" />
              {NODES.map((a, i) => (
                <g key={a} transform={`translate(${pt(71, a)})`}>
                  <circle r="8" className="tc-node" />
                  <g className="tc-seal">
                    <Seal kind={i} />
                  </g>
                </g>
              ))}
            </g>

            {/* inner seals */}
            <g className="tc-spin-mid">
              <circle r="41" className="tc-ghost" />
              <path d={`M${pt(41, 0)} L${pt(41, 90)} L${pt(41, 180)} L${pt(41, 270)} Z`} className="tc-ghost" />
              <circle r="41" pathLength={1} className="tc-draw d3" />
              <path d={`M${pt(41, 0)} L${pt(41, 90)} L${pt(41, 180)} L${pt(41, 270)} Z`} pathLength={1} className="tc-draw d4" />
              <circle r="24" className="tc-thin" />
            </g>

            {/* orbiting dots, like a system spinner */}
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i} className="tc-orbit" style={{ animationDelay: `${i * 0.13}s` }}>
                <circle cx="0" cy="-56" r="3.1" className="tc-dot" />
              </g>
            ))}

            {/* the light at the centre */}
            <g className="tc-core">
              <circle r="7.5" className="tc-fill" />
              {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                <line key={a} x1={11 * Math.cos(deg(a))} y1={11 * Math.sin(deg(a))} x2={16 * Math.cos(deg(a))} y2={16 * Math.sin(deg(a))} />
              ))}
            </g>
          </g>
        </svg>
        <div className="loader-text">{status}</div>
        <div className={`loader-bar ${intro ? 'intro' : ''}`}>
          <span style={{ width: `${Math.max(2, pct * 100)}%` }} />
        </div>
        {intro && <div className="loader-pct">{Math.round(pct * 100)}%</div>}
      </div>
    </div>
  );
}
