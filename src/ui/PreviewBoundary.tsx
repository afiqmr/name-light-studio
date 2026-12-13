import { Component, type ReactNode } from 'react';

/** Keeps the rest of the app usable if the 3D view cannot start (no WebGL). */
export class PreviewBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="viewport no-gl">
          <div className="hud-pill">3D preview needs WebGL. Turn on hardware acceleration in your browser. Parts and exports still work.</div>
        </div>
      );
    return this.props.children;
  }
}
