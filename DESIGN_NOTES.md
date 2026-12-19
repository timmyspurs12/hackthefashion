# DRAPE reference-inspired landing-page redesign

## Direction

This revision translates the uploaded Carty landing-page reference into DRAPE's own product identity. It borrows the visual rhythm and composition, not the reference brand, copy, or financial product assets.

## Visual system

- Large near-black hero with rounded lower corners.
- Header navigation set within the hero.
- Asymmetric headline and supporting copy/CTA.
- Original generated garment triptych as a wide hero visual.
- Centered circular explore marker crossing the hero-to-page transition.
- Light editorial feature section with a four-tile, asymmetric feature grid and one dark tile.
- Explanatory principles section with truthful product facts (two source photos, two simulated variations, no fit predictions).
- Dark comparison studio embedded in the light page.
- Chartreuse primary action, restrained ink/grey neutrals and no CSS gradients.

## Preserved behaviour

- Person and garment photo selection, drag/drop, compression and preview.
- Consent gate, volume selector and idempotency key generation.
- Existing `/api/status` and `/api/try-on` request flow.
- Existing compare/change-layer view and truthful pending-provider states.
- No fabricated Clothsy renders, fit claims or fidelity scores.

## Added visual asset

`public/images/drape-fashion-stack.webp` is an original AI-generated editorial garment composition created for DRAPE. It is artwork only; it is not represented as a live try-on output.

## Files in this patch

- `components/drape-workbench.tsx`
- `app/globals.css`
- `public/images/drape-fashion-stack.webp`
- `public/images/drape-editorial-hero.webp` (retained feature image)

## Validation performed in this environment

- TypeScript TSX syntax parse: passed, zero parse diagnostics.
- PostCSS stylesheet parse: passed.
- CSS gradients: none.
- Full Next.js build/browser visual QA: not run here. Run locally in Ubuntu after applying.
