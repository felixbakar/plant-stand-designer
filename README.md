# Plant Stand Designer

A small CAD program for modular plant stands that you print on an ordinary FDM
3D printer. It runs entirely in the browser.

**Open the app: <https://felixbakar.github.io/plant-stand-designer/>**

The user interface is in Swedish. Code, comments and documentation are in
English.

## What it does

- **3D editor.** Place plates, posts, beams, couplings, brackets, braces, LED
  mounts and cable clips. Move, turn and resize them with handles, type
  dimensions directly in the 3D view, or use the inspector. Parts snap to each
  other and to a grid.
- **Real modular joints.** When two parts touch, the app creates the joint:
  tenon and socket, dovetail, screw, heat-set insert, snap-fit or locking pin.
  Every joint has a defined clearance for press fit, loose fit, screwed or
  lockable mounting. The base tolerance is 0.2 mm per side and adjustable.
- **Printable geometry.** The model on screen is the same watertight mesh that
  is exported. Plates are ribbed and print deck down, posts print lying, large
  plates are divided with dovetails and long bars are spliced to fit the bed.
- **Structural check.** Follows the weight from pot to floor, shows the load per
  support, finds long spans, sagging, buckling, tipping, overlaps and floating
  parts, and offers one-click repairs. All assumptions are listed.
- **Specification.** Every save or export generates a full list of dimensions,
  joints, fasteners, print time and filament. Copy it as text or export it as
  JSON, CSV or a PDF with drawings.
- **Plastic or wood.** Every stand has a printed and a wooden version. Wood uses
  sizes that shops sell and comes with a cut list. Prices for both are counted in
  whole rolls, lengths and sheets, from shop prices that can be edited.
- **STL export.** The whole stand, each part flat on the bed or in place, or a
  ZIP with every unique part named by the number of copies to print. There is
  also a small test print for finding the right clearance.
- **Visual mode.** Themes, colours, finishes, transparency, visible print layers
  and plants for scale. It never changes a dimension.
- **Projects.** Stored in the browser with automatic saving, versions, copies and
  import/export of project files. Works offline and can be installed.

### Limits

The strength figures are estimates for comparing designs, not a guarantee. Load
the finished stand with sandbags before you trust it with plants, and fix tall
stands to the wall.

## Architecture

TypeScript, React, Three.js, Zustand and Vite. There is no backend.

```
src/
  core/         Domain types, vector maths
  library/      Component definitions, catalogue, inspector fields
  model/        Factories, templates, editing operations, smart placement, validation
  connections/  Joint detection, fits and tolerances, joint geometry
  geometry/     CSG kernel, part builders, bed splitting, web worker
  structure/    Materials, load paths, spans, stability, findings
  export/       STL, ZIP, PDF, CSV, JSON, specification
  storage/      IndexedDB, preferences
  state/        Stores for project, interface and derived data
  viewer/       Three.js stage, picking, dragging, snapping, dimensions
  appearance/   Themes and finishes
  settings/     Printer presets and defaults
  ui/           React panels, dialogs and styles
```

How a change flows through the app:

1. The project store holds a plain list of components. Every edit is undoable.
2. `connections/detect.ts` finds which parts touch. `connections/joints/` turns
   each contact into features (additions and cuts) in the parts' own space.
3. `geometry/` evaluates the features in web workers and caches the result by
   content, so moving a whole stand rebuilds nothing.
4. The viewport, the structural check and the exports all read that result.

Joints are derived on every change and never stored. Only the chosen joint type
is saved, so moving a part can not leave a stale hole behind.

### The geometry kernel

`src/geometry/kernel` is a compact solid modeller without dependencies. Booleans
use BSP trees that are limited to the area around each feature. Afterwards the
fragments are merged per plane and triangulated from shared boundary vertices,
which keeps the mesh closed. The unit tests check every joint type for open
edges and for parts that overlap when assembled.

## Development

Requires Node.js 22.12 or later.

```sh
npm install
npm run dev          # development server
npm run typecheck
npm run test:unit    # geometry, joints, loads, exports
npm run build        # production build in dist/
npm run preview      # serve the production build
npx playwright install chromium webkit
npm run test:e2e     # browser tests against the production build
```

`node scripts/render-icons.mjs` renders the library pictures from the real part
geometry. Run it after changing the catalogue.

### Adding a component

1. Add its parameters to `ParamsByType` in `core/types.ts`.
2. Describe it in `library/` (fields, bounds, ends or flanges, handles).
3. Build its solid in `geometry/parts/` and register it in `geometry/build.ts`.
4. Add an entry to `library/catalog.ts` and a place for it in `model/placement.ts`.

## Publishing

GitHub Pages serves the static files in `dist/`. Vite is configured with the base
path `/plant-stand-designer/`, so all assets resolve under the project address.
The app is a single page without client-side routes and needs no server rules.

`.github/workflows/deploy.yml` runs on every push to `main`:

1. Install, type check, run the unit tests and build for production.
2. Run the browser tests on that build, in parallel, in Chromium and WebKit.
3. Publish `dist/`.
4. Test the public address.

A failing step stops the publishing, so the live page always shows the latest
version that passed. The repository setting *Pages → Source* must be *GitHub
Actions*. To host under another path, set `BASE_PATH` when building.

`.github/workflows/lockfile.yml` refreshes `package-lock.json` when
`package.json` changes.

Projects are stored in the visitor's own browser (IndexedDB). Publishing a new
version never touches them, and older project files are upgraded when opened.

## Licence

MIT, see [LICENSE](LICENSE). The typeface National Park is used under the SIL
Open Font License, see `src/assets/fonts/OFL.txt`.
