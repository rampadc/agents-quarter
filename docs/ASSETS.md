# Original pixel assets

All production office art is original, locally generated pixel sprite artwork in `src/game/art.ts`. It includes the 2:1 isometric room, parquet, cutaway walls, city windows, fourteen furniture/environment textures, and twenty-four base walking, idle and typing frames for two expressive human archetypes. The supplied handoff reference was inspected for composition and density; it is never drawn as a production game asset.

Phaser uses nearest-neighbour sprite filtering, integer drawing and depth ordering. The live compositor renders the observed workers and their activity. Appearance follows available identity metadata. Earlier configurable wardrobe, model-classification and rank/role previews are historical features and are not part of the current observer UI.

The late shift adds a daylight version of the room, lift doors, a drinks machine, a desk lamp, a can of coffee and a notebook in `src/game/night-art.ts`, drawn the same way. Darkness is a see-through layer painted at run time, thinner around lamps and windows. The clock face shows the hour the room is lit for.

The original small bitmap font is retained for the game brand. Controls, task titles and metadata use readable locally rendered system fonts at appropriate sizes and contrast; no font is fetched from a CDN. No third-party image, game sprite, photo or hosted asset is used. Dependency licences remain with their upstream packages. Rights to redistribute the supplied reference are not assumed.
