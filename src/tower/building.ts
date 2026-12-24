export const projects = [
  {
    floor: 19,
    name: "Atlas",
    task: "Design review ready",
    icon: "✓",
    color: "#85ceff",
    question: "Waiting for a decision on the navigation layout.",
  },
  {
    floor: 12,
    name: "Orchid",
    task: "Parser fix needs approval",
    icon: "?",
    color: "#ffd05b",
    question: "Waiting for approval to apply the parser fix.",
  },
  {
    floor: 3,
    name: "Relay",
    task: "Checking logs",
    icon: "↗",
    color: "#77e1bd",
    question: "Waiting for a sample request to reproduce the log issue.",
  },
];
// Project both faces of a square footprint with the same 2:1 basis as the room.
const pitch = 30;
export const level = (floor: number) => 823 - floor * pitch;
export const liftLevel = (floor: number) => level(floor) - 31;
export function tower(c: CanvasRenderingContext2D) {
  const rect = (x: number, y: number, w: number, h: number, col: string) => {
    c.fillStyle = col;
    c.fillRect(x, y, w, h);
  };
  function box(x: number, y: number, w: number, h: number) {
    for (const side of [-1, 1]) {
      c.save();
      c.transform(side, -0.5, 0, 1, x, y);
      rect(0, -h, w, h, side === 1 ? "#485964" : "#223642");
      rect(0, -h, w, 2, "#c7bfaa");
      c.restore();
    }
    c.fillStyle = "#78868a";
    c.beginPath();
    c.moveTo(x, y - h);
    c.lineTo(x + w, y - h - w / 2);
    c.lineTo(x, y - h - w);
    c.lineTo(x - w, y - h - w / 2);
    c.fill();
  }
  box(232, 894, 214, 12);
  for (const side of [-1, 1]) {
    c.save();
    c.transform(side, -0.5, 0, 1, 232, 0);
    rect(0, 205, 204, 677, "#0c1c29");
    for (let f = 0; f <= 20; f++) {
      const y = level(f) + 32,
        h = f ? pitch : 27;
      const lit = f === 0 || projects.some((p) => p.floor === f);
      for (let j = 0; j < 10; j++) {
        const x = j * 20 + 3,
          k = (j * 13 + f * 7 + side + 1) % 9;
        const g = c.createLinearGradient(x, y, x + 8, y + h);
        g.addColorStop(0, lit ? "#ffeca9" : k < 4 ? "#284251" : "#142d3e");
        g.addColorStop(1, lit ? "#b4733e" : "#061423");
        c.fillStyle = g;
        c.fillRect(x, y + 3, 18, h - 4);
        if (lit) {
          rect(x + 2, y + 6, 13, 2, "#fff4cb");
          if (f && k !== 2) {
            rect(x, y + 22, 17, 6, "#594034");
            rect(x + 2, y + 14, 10, 6, "#26303b");
            rect(x + 6, y + 20, 2, 3, "#443633");
          }
        } else if (k === 2) rect(x + 4, y + 15, 3, 4, "#785544");
      }
      rect(0, y, 204, 1.6, side === 1 ? "#728391" : "#546878");
      rect(0, y + 2, 204, 2, "#1b3343");
    }
    if (side === -1) {
      rect(113, 255, 60, 627, "#161e26");
      for (let x = 117; x < 170; x += 13) {
        rect(x, 255, 11, 625, "#527289");
        rect(x, 255, 2, 625, "#c1dbe9");
      }
      for (let f = 0; f <= 20; f++) {
        rect(115, level(f) + 32, 56, 4, "#30485b");
        rect(115, level(f) + 36, 56, 2, "#c9deee");
      }
    }
    c.restore();
  }
  box(232, 255, 207, 10);
  box(157, 177, 43, 30);
  box(295, 176, 53, 37);
  box(232, 217, 34, 17);
  rect(199, 21, 3, 98, "#b8bdba");
}
