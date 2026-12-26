# Development plan

## Goal

A small but real CAD tool for modular, 3D-printable plant stands. It runs
entirely in the browser and is published on GitHub Pages.

## Principles

1. **The preview is the part.** The viewport shows the same watertight mesh
   that is exported as STL. There is no separate "display model".
2. **Joints are derived, never stored.** The app detects which components touch
   and generates tenons, sockets, holes and fasteners from that. Moving a part
   can therefore never leave stale holes behind. Only the user's *choice* of
   joint type is saved.
3. **Printing decides the design.** Ribbed plates print deck down, posts print
   lying so that layers run along the load, tenons are separate parts for the
   same reason, and large plates are divided with dovetails.
4. **No false guarantees.** Every strength figure states its assumptions.

## Architecture

| Folder            | Responsibility                                              |
| ----------------- | ----------------------------------------------------------- |
| `core/`           | Domain types, vector maths, ids                             |
| `library/`        | Component definitions, catalogue, inspector fields          |
| `model/`          | Factories, templates, generators, editing operations        |
| `connections/`    | Joint detection, fits and tolerances, joint geometry        |
| `geometry/`       | CSG kernel, part builders, bed splitting, web worker        |
| `structure/`      | Load paths, spans, stability, materials, suggestions        |
| `export/`         | STL, ZIP, JSON, CSV, PDF, specification                     |
| `storage/`        | IndexedDB, project files, migrations                        |
| `state/`          | Zustand stores, undo history, derived data                  |
| `viewer/`         | Three.js viewport, picking, dragging, snapping, dimensions  |
| `appearance/`     | Themes and finishes                                         |
| `settings/`       | Printer and project defaults                                |
| `ui/`             | React panels, dialogs and mobile layout                     |

Dependencies point downwards only: `ui` and `viewer` know about `state`, which
knows about the domain folders. The domain folders never import UI code, so
they run unchanged in the worker and in the unit tests.

## Order of work

1. Geometry kernel with tests for watertight output.
2. Components and joints, tested for interference when assembled.
3. Structural analysis, specification and exports.
4. Viewport and editor interface for desktop and phone.
5. Storage, appearance mode, printer settings.
6. End-to-end tests, automatic publishing, verification of the live page.
7. Improvements.
