# Jetlagoon Rush

HTML5 jet ski racing game — plain HTML, CSS, JavaScript + Three.js (bundled, no CDN).

**Play online:** hosted on Vercel from this repository.
**Run locally:** `npx serve .` then open the link (ES modules need a server).
**CrazyGames:** zip the contents with `index.html` at the root.

## Design system
- Background image only (no buttons baked in): `bg-main`, `bg-sea`, `bg-levels`
- Game name logo PNG (transparent) at top-middle with padding: `logo`
- Div container background image (empty panel artwork): `container`
- Title logo images: `title-shop`, `title-levels`, `title-garage`, `title-daily`, `title-profile`, `title-settings`, `title-result`
- Shop cards: image + name + price + CSS button (`ski-blue/red/green/gold`)
- All buttons, panels, cards and text are HTML+CSS. 3D model only during racing.
- UI images are embedded as data URIs in `js/assets.js` so the repo is all text files.

Change prices/rewards/difficulty/maps in `js/config.js`. Save data: browser localStorage.
Controls: W/Arrow gas, S brake, A,D steer, F/Space NOS boost, C camera, T look back, R reset, P pause. Mobile: touch buttons, landscape.
