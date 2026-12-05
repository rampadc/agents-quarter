> Historical visual review slice. The current app connects this approved Phaser direction to the local workforce service; see the repository README for current startup and controls.

# Phaser room preview

This is the current visual review build. It contains one furnished room and two animated, simulated workers. The active frontend is a full-window Phaser 4.2.1 canvas with an in-game HUD; it does not connect to Codex or expand the workforce. The earlier backend and management implementation remain on disk while this visual direction is reviewed.

```sh
npm install
npm run preview:room
```

Open http://127.0.0.1:5175. This standalone preview needs no backend or database. For a static build, `npm run build` produces `dist/`; the existing local server can serve it with `npm start`.

The room uses original local sprite textures and pixel lettering. Its palette combines honey/walnut wood, cream plaster, navy, denim blue, amber and coral. There is no green interface theme and no remotely loaded art or font. Phaser owns the scene, sprite animation, camera, pointer interaction, and HUD.

Mara types and walks to the planning board. Pip works at his desk and takes a coffee break. Their movement follows collision-checked grid paths. All activity is labelled simulated; these characters are visual preview samples, not real provider telemetry.

Controls:

- Drag to pan; scroll or `+` / `-` to zoom.
- `Space` pauses/resumes the room; the speed button cycles 1×, 2×, 4×.
- `F` or `0` fits the room.
- Click a character or a portrait, or press `1` / `2`, to inspect a worker.
- `H` hides/restores the HUD; `Escape` closes an inspector or help panel.
- Fullscreen and help are available through in-game buttons. Keyboard-accessible equivalent controls appear when reached with Tab.

Verification includes deterministic two-worker navigation, production TypeScript/build checks, and independent rendered interaction checks by GPT-6.1 Terra at desktop and mobile sizes. Screenshots are saved under `screenshots/phaser-*`.

Further rooms, real telemetry in the new renderer, and broader management UI are intentionally held until the visual preview has been reviewed.
