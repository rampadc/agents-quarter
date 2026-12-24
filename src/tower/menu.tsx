import { createRoot } from "react-dom/client";
import { GameMenu } from "../game/GameMenu";
import type { OfficeClient } from "../game/client";
import css from "../game/game.css?inline";

export function openMenu(
  client: OfficeClient,
  visit: (id: string, worker?: string) => void,
) {
  if (document.querySelector("#tower-menu")) return;
  const host = document.createElement("div");
  host.id = "tower-menu";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const mount = document.createElement("div");
  shadow.append(style, mount);
  document.body.append(host);
  const root = createRoot(mount);
  const close = () => {
    host.remove();
    queueMicrotask(() => root.unmount());
  };
  root.render(
    <GameMenu
      client={client}
      tower={{
        close,
        visit: (id, w) => {
          close();
          visit(id, w);
        },
      }}
    />,
  );
}
