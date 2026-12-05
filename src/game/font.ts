import Phaser from "phaser";
// Original 5x7 pixel lettering, baked locally into a Phaser bitmap font.
const letters: Record<string, string> = {
  A: "01110/10001/10001/11111/10001/10001/10001",
  B: "11110/10001/10001/11110/10001/10001/11110",
  C: "01111/10000/10000/10000/10000/10000/01111",
  D: "11110/10001/10001/10001/10001/10001/11110",
  E: "11111/10000/10000/11110/10000/10000/11111",
  F: "11111/10000/10000/11110/10000/10000/10000",
  G: "01111/10000/10000/10111/10001/10001/01110",
  H: "10001/10001/10001/11111/10001/10001/10001",
  I: "111/010/010/010/010/010/111",
  J: "00111/00010/00010/00010/10010/10010/01100",
  K: "10001/10010/10100/11000/10100/10010/10001",
  L: "10000/10000/10000/10000/10000/10000/11111",
  M: "10001/11011/10101/10101/10001/10001/10001",
  N: "10001/11001/10101/10011/10001/10001/10001",
  O: "01110/10001/10001/10001/10001/10001/01110",
  P: "11110/10001/10001/11110/10000/10000/10000",
  Q: "01110/10001/10001/10001/10101/10010/01101",
  R: "11110/10001/10001/11110/10100/10010/10001",
  S: "01111/10000/10000/01110/00001/00001/11110",
  T: "11111/00100/00100/00100/00100/00100/00100",
  U: "10001/10001/10001/10001/10001/10001/01110",
  V: "10001/10001/10001/10001/10001/01010/00100",
  W: "10001/10001/10001/10101/10101/11011/10001",
  X: "10001/10001/01010/00100/01010/10001/10001",
  Y: "10001/10001/01010/00100/00100/00100/00100",
  Z: "11111/00001/00010/00100/01000/10000/11111",
  "0": "01110/10011/10101/10101/11001/10001/01110",
  "1": "00100/01100/00100/00100/00100/00100/01110",
  "2": "01110/10001/00001/00010/00100/01000/11111",
  "3": "11110/00001/00001/01110/00001/00001/11110",
  "4": "00010/00110/01010/10010/11111/00010/00010",
  "5": "11111/10000/10000/11110/00001/00001/11110",
  "6": "01110/10000/10000/11110/10001/10001/01110",
  "7": "11111/00001/00010/00100/01000/01000/01000",
  "8": "01110/10001/10001/01110/10001/10001/01110",
  "9": "01110/10001/10001/01111/00001/00001/01110",
  ":": "0/1/1/0/1/1/0",
  ".": "0/0/0/0/0/11/11",
  ",": "0/0/0/0/0/10/10",
  "-": "000/000/000/111/000/000/000",
  "+": "000/010/010/111/010/010/000",
  "/": "00001/00010/00010/00100/01000/01000/10000",
  "!": "1/1/1/1/1/0/1",
  "?": "01110/10001/00001/00010/00100/00000/00100",
  "[": "111/100/100/100/100/100/111",
  "]": "111/001/001/001/001/001/111",
  "(": "01/10/10/10/10/10/01",
  ")": "10/01/01/01/01/01/10",
  ">": "100/010/001/001/001/010/100",
  "<": "001/010/100/100/100/010/001",
  "=": "000/000/111/000/111/000/000",
  "%": "11001/11010/00010/00100/01000/01011/10011",
  "*": "00000/10101/01110/11111/01110/10101/00000",
  "'": "1/1/0/0/0/0/0",
  "|": "1/1/1/1/1/1/1",
};
function buildFont(scene: Phaser.Scene, key: string, color: string) {
  const chars = Array.from({ length: 95 }, (_, i) =>
    String.fromCharCode(i + 32),
  ).join("");
  const canvas = document.createElement("canvas");
  canvas.width = chars.length * 6;
  canvas.height = 8;
  const c = canvas.getContext("2d")!;
  c.fillStyle = color;
  [...chars].forEach((char, i) => {
    const rows = letters[char.toUpperCase()]?.split("/") || [];
    rows.forEach((row, y) =>
      [...row].forEach((bit, x) => {
        if (bit === "1") c.fillRect(i * 6 + x, y, 1, 1);
      }),
    );
  });
  scene.textures.addCanvas(key, canvas);
  scene.cache.bitmapFont.add(
    key,
    Phaser.GameObjects.RetroFont.Parse(scene, {
      image: key,
      width: 6,
      height: 8,
      chars,
      charsPerRow: 95,
      "offset.x": 0,
      "offset.y": 0,
      "spacing.x": 0,
      "spacing.y": 0,
      lineSpacing: 1,
    }),
  );
}
export function text(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  size = 12,
  color = 0xf9e8c6,
) {
  const hex = color.toString(16).padStart(6, "0");
  const key = `quarter-font-${hex}`;
  if (!scene.textures.exists(key)) buildFont(scene, key, `#${hex}`);
  return scene.add.bitmapText(Math.round(x), Math.round(y), key, label.toUpperCase(), size);
}

export function uiText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  size = 14,
  color = 0xf9e8c6,
  weight: "normal" | "bold" = "normal",
) {
  const value = scene.add.text(x, y, label, {
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: `${size}px`,
    fontStyle: weight,
    color: `#${color.toString(16).padStart(6, "0")}`,
    resolution: 2,
  });
  value.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return value;
}
