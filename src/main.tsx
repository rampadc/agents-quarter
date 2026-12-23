import React from "react";
import { createRoot } from "react-dom/client";
import { startRoomPreview } from "./game/start";
import { OfficeClient } from "./game/client";
import { GameMenu } from "./game/GameMenu";
import { GuideDock } from "./game/GuideDock";
import { TowerView } from "./game/TowerView";
import "./game/game.css";
const root = document.getElementById("root")!;
const game = startRoomPreview(root);
const client = new OfficeClient(game);
const menuElement = document.createElement("div");
root.append(menuElement);
const menu = createRoot(menuElement);
menu.render(
  <>
    <GameMenu game={game} client={client} />
    <TowerView game={game} client={client} />
    <GuideDock game={game} client={client} />
  </>,
);
(window as any).__quarterClient = client;
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    menu.unmount();
    menuElement.remove();
    client.dispose();
    delete (window as any).__quarterClient;
  });
