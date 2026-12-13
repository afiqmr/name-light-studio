# Name Light Studio

Browser app for designing 3D-printable LED name signs. No backend: geometry runs in your browser, so the app is a static site.

![Marquee preset, day](screenshots/n-marquee-day.png)

## Deploy on Vercel

1. Push this repo to GitHub.
2. On vercel.com, choose Add New, Project, and import the repo.
3. Keep the detected settings (Vite, `npm run build`, output `dist`). `vercel.json` already sets them.
4. Deploy. Every push to `main` redeploys.

## Run locally

Needs Node.js 20 or newer.

    npm install
    npm run dev          # open the printed http://localhost:5173 URL

Other commands:

    npm run build        # typecheck + production build into dist/
    npm run preview      # serve dist/
    npm run test:geometry  # builds sample names in Node, checks every part is watertight, writes STLs to test-output/

## Code layout

    src/geometry/   pure geometry, no React (runs in a Web Worker)
      flatten.ts    font curves -> polygons (tolerance-based subdivision)
      layout.ts     text layout, kerning, 1-2 lines, cap-height scaling
      solids.ts     manifold-3d: outline cleanup, wall offset, extrude, subtract
      engine.ts     build entry point
      printers.ts   printer profiles (Bambu Lab A1, A1 mini, custom) + bed-fit check
      stl.ts        binary STL writer
      worker.ts / client.ts  worker and its main-thread wrapper
    src/ui/         React components (sidebar, inspector, 3D preview, export)
    src/state/      settings + localStorage
    src/fonts.ts    bundled OFL fonts

## Geometry conventions

- Units: millimetres.
- Letter height = cap height of the lit face (height of a capital H in that font). The shell wall sits outside that outline.
- Each part is exported lying flat, back side down on z = 0, min corner at the origin.
