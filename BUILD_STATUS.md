# DRAPE Premium Workspace Redesign

## Included
- Rebuilt the DRAPE workbench presentation into a dark premium creative workspace.
- Added an original generated fashion-editorial hero image at `public/images/drape-editorial-hero.png`.
- Reworked upload cards with active hover/drag states, uploaded-image previews and accessible file inputs.
- Added dynamic source-image progress, live volume labels, comparison/change-layer tabs, reset action and clear status treatments.
- Preserved current API routes, client-side image compression, consent gate and idempotency behavior.
- Kept all try-on result slots explicitly in an awaiting-provider state; no generated render or fidelity score is fabricated.
- Uses existing Next font variables (Bodoni Moda and Source Sans 3) rather than banned generic font families.
- Uses flat fills; no CSS gradients.

## Required local validation
Run in the project:

```bash
npm run typecheck
npm run lint
npm run build
```

Then manually verify at 1440px, 850px, 390px and 375px widths. Check image selection, drag/drop, replacement, reset, consent, slider labels, tabs and local API status.

## Current integration state
Clothsy API adapter remains pending verification against the official API contract and credentials. The application does not claim a try-on has completed until a real provider integration returns images.
