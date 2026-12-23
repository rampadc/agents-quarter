import type Phaser from "phaser";

/** Stops the room reacting to keys and clicks meant for a layer above it. */
export function setRoomInput(game: Phaser.Game, enabled: boolean) {
  for (const key of ["office", "hud"]) {
    const scene = game.scene.getScene(key);
    if (!scene?.input) continue;
    scene.input.enabled = enabled;
    if (scene.input.keyboard) scene.input.keyboard.enabled = enabled;
  }
}
