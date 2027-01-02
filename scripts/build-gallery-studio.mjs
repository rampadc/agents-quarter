import { buildSync } from "esbuild";
import { writeFileSync } from "node:fs";
const js = buildSync({
  entryPoints: ["scripts/gallery-studio.mjs"],
  bundle: true,
  minify: true,
  write: false,
}).outputFiles[0].text;
writeFileSync(
  process.argv[2],
  '<!doctype html><style>body{margin:0}aside{position:fixed;bottom:10px;left:15px;color:white;font:15px system-ui;background:#231c19cc;padding:12px;border-radius:10px}</style><aside>Drag to orbit · Scroll to zoom　<label>Room <input id="fill" type="range" min=".1" max="3" step=".05" value=".65"></label> <label>Shelves <input id="spill" type="range" min="0" max="3" step=".05" value=".45"></label> <button>Reset view</button></aside><script>' +
    js +
    "</script>",
);
