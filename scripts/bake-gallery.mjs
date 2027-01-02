// node scripts/bake-gallery.mjs /path/to/output
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const dir = resolve(process.argv[2]);
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
async function capture(name, data) {
  const file = dir + "/" + name + ".html";
  execFileSync(process.execPath, ["scripts/build-gallery-studio.mjs", file]);
  if (data)
    writeFileSync(
      file,
      readFileSync(file, "utf8").replace(
        "<script>",
        () =>
          "<script>window.galleryBake=" +
          JSON.stringify(data) +
          ";</script><script>",
      ),
    );
  const page = await browser.newPage({
    viewport: { width: 1774, height: 887 },
  });
  page.on("pageerror", (err) => console.error(err));
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(async () => {
    await window.bakeReady;
    document.querySelector("aside").hidden = true;
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: dir + "/" + name + ".png" });
  if (!data)
    writeFileSync(
      dir + "/scene.json",
      await page.evaluate(() => JSON.stringify(window.gallerySource())),
    );
  if (data) {
    const model = await page.evaluate(() => window.exportGallery());
    writeFileSync(dir + "/walnut-gallery.glb", Buffer.from(model, "base64"));
  }
  await page.close();
}
try {
  await capture("before");
  if (!process.argv.includes("--preview")) {
    execFileSync(
      process.env.BLENDER || "/Applications/Blender.app/Contents/MacOS/Blender",
      [
        "-b",
        "--factory-startup",
        "--python-exit-code",
        "1",
        "--python",
        "scripts/gallery-bake.py",
        "--",
        dir,
      ],
      { stdio: "inherit" },
    );
  }
  const encoded = (file) => readFileSync(dir + "/" + file).toString("base64");
  await capture("after", {
    coords: encoded("coords.bin"),
    light: "data:image/png;base64," + encoded("light.png"),
    grain: "data:image/png;base64," + encoded("grain.png"),
  });
} finally {
  await browser.close();
}
