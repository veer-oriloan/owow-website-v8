# O'WOW — website, V8 draft

A draft homepage for O'WOW (data for Physical AI: real people doing real work, captured and verified so robots
can learn from it). Dark theme, told as one scroll.

- **The film** — ink drawings on a dark drafting sheet, drawn live in WebGL: a human hand and a robot, where
  models break, a technician traced as data.
- **One capture** — what one recording holds: the camera moves from sensor to sensor on an illustrated
  technician, then the whole act, step by step.
- **How we work** — a camera flight over one engraved plate of five figures, joined by a line that loops back
  into continuous evaluation.
- **The engraved hall** — a three.js temple drawn as white-ink hatching: a gallery of industries, then the
  rotunda, where an orange robot arm wakes under the oculus.
- **The end** — the two ways in (for teams building Physical AI, and for workplaces).

Sections are joined only by camera moves, with no object carried between them. The page is one sheet seen by
one 3D camera: it rises off the film, orbits onto One capture, and pulls back over How we work's plate. The
plate lies on the hall's forecourt floor, so the camera cranes down onto it. At the end the camera rises
through the oculus to the last screen.

All drawings are illustrations, not footage.

## Run locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Built for desktop first; the phone layout works but is still to be polished.

## Live preview

https://veer-oriloan.github.io/owow-website-v8/ — rebuilt and redeployed by `.github/workflows/pages.yml` on every
push to `main`.

## Static build

```bash
NEXT_PUBLIC_BASE_PATH=/owow-website-v8 npx next build
```

writes a static copy of the site to `out/`, for hosting under that path (for example GitHub Pages). Without
the variable it is a normal Next.js app.

## Where things are

- `src/app/` — the page, layout and global styles
- `src/components/` — the sections: `Film`, `Layers` (One capture), `Method` (How we work), `Hall`, `End`,
  plus `Nav`, `Footer` and `Places` (the hall's fallback where WebGL is off or motion is reduced)
- `src/v8/flow.ts` — the page's one camera and the hand-overs between sections
- `src/v8/film.ts`, `scenes.ts`, `art-data.ts` — the ink film (WebGL)
- `src/v8/hall/` — the engraved hall (three.js): geometry and camera, engraving shaders, timeline
- `src/lib/content.ts` — the site's copy
- `public/v8/` — the drawings
