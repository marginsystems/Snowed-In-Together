# Snowed In Together (Restored Arcade Fork)

Maya and Rosa are snowed in. Hold hands, gather warm lanterns through the rising winter storm, and find your way back to the glowing cabin shelter together.

## Origin & Attribution

- **Original Creator:** Shamika Moses ([`shamikamoses1234-lang/Snowed-In-Together`](https://github.com/shamikamoses1234-lang/Snowed-In-Together))
- **Year:** 2026 (created for GameDev.tv Holiday Jam 2026)
- **License:** MIT License (preserved intact in [`LICENSE`](./LICENSE))

## Open Web Arcade Polish Pass (December 2026)

Restored and modernized for [Open Web Arcade](https://openwebarcade.com) by Marat Arguinbaev (`marginsystems`):

- **Full-Viewport Game Stage:** Launches straight into a full-bleed (`100vw x 100dvh`) animated snowy pine forest without surrounding webpage essays, headers, or scrollbars.
- **Minimal UI, Crisp SVG Icons & Tight Framing:** Replaced all Unicode emojis across UI and canvas with a cohesive custom SVG icon set, condensed overlay and HUD text, and reduced excessive pill border radii to crisp framed storybook geometry.
- **Interactive Tutorial ("First Steps"):** Teaches walking, gathering lanterns, dashing (`Space`) past frost shadows, holding hands (`E`) to restore warmth, and entering the shelter through hands-on play.
- **Dedicated Settings & Controls Panel:** Houses the full controls reference, storm pace selector (`Cosy` / `Brave`), audio toggles, on-screen D-Pad mode (`Auto` / `On` / `Off`), click-to-walk toggle, reduced motion, chapter picker, and a Story Journal preserving all 12 original story beats.
- **Polished Winter Assets & Atmosphere:** Upgraded twilight-to-dawn sky with moon halo and northern aurora, layered snowy ridges, wind-swaying snow-draped pine trees, detailed log cabin shelter with mullioned windows and chimney smoke, refined Maya & Rosa sprites carrying a swinging shared brass lantern, snow footprint trails, brass post lanterns, and swirling frost-wisp shadows.
- **Self-Hosted Sandbox Build & Score Wiring:** Extracted the original 32-second music-box MP3 to `assets/music.mp3` (with Web Audio fallback and procedural SFX), removed external Google Fonts CDN calls, added `snowedin.v1` persistence, and wired `window.OWA?.score?.(...)` on live chapter and run clears.

Legacy upstream files (`touch.html`, `Snowed In Together index.html`, `snowed-in-together-gameplay-20s.mp4`) are preserved in the repository root as historical reference and excluded from `dist/`.

## Building

```bash
node build.mjs
```

Outputs a clean, self-hosted static build to `dist/`.
