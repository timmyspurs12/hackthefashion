# DRAPE

**Two sizes. One photo.**

DRAPE is a visual comparison workbench for second-hand fashion. It is designed to help shoppers preview the same garment in two controlled visual-volume variations before deciding whether to contact a seller.

## Important limitation

The two variations are simulations of visual garment volume. They are not actual garment sizes, measurements, a prediction of physical fit, or a purchase guarantee. DRAPE must never present them as fit guidance.

## Project status

The visual workbench foundation is in place. The current empty result canvases are labelled as awaiting genuine Clothsy renders. Clothsy API integration is pending credentials and verification against the official API contract.

## Design direction

DRAPE uses an editorial fashion-inspection direction: Bodoni Moda display typography, Source Sans 3 interface typography, cool paper and ink surfaces, a restrained cobalt accent, garment-construction drawings, and large side-by-side visual study canvases. Empty model illustrations are placeholders only; they are not generated try-on results.

See [UNVIBE.md](./UNVIBE.md) for the interface design rules used by this project.

## Local development

Install dependencies with `npm install`, then run `npm run dev`.

Useful checks:

```bash
npm run typecheck
npm run lint
npm run build
```

## Environment

Copy `.env.example` to `.env.local` and only add credentials after the real provider variable names and API contract have been confirmed. Never expose the Clothsy API key to browser-side code.
