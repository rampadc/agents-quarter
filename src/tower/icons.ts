// Inline line art shares the button's colour, including focus and hover states.
const paths = {
  avatars:
    "M8 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M1 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M15 5a3.5 3.5 0 0 1 0 7M17 15q5 0 5 6",
  person: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 1 0 0 9M4 21q0-7 8-7t8 7",
  assistant:
    "M9 12a4 4 0 1 0 0-8 4 4 0 1 0 0 8M2 21q0-7 7-7t7 7M19 2l1 4 3 1-3 1-1 4-1-4-3-1 3-1z",
  show: "M2 12Q12-3 22 12 12 27 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 1 0 0 6",
  hide: "M3 3l18 18M9 5.5Q16 3 22 12l-3 4M6 7Q3 9 2 12q6 9 14 6M9 10a3 3 0 0 0 5 5",
  sound: "M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 5q6 7 0 14",
  muted: "M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5",
  locate: "M12 19a7 7 0 1 0 0-14 7 7 0 1 0 0 14M12 2v5m0 10v5M2 12h5m10 0h5",
  shirt: "M8 4q4 6 8 0l6 3-2 5-3-1v10H7V11l-3 1-2-5z",
  palette:
    "M12 3a9 9 0 1 0 0 18q3 0 2-3t3-3q5 0 4-5-2-7-9-7ZM7 11h.5M11 7h.5M16 9h.5M8 15h.5",
  hair: "M4 14Q1 5 10 3q11-2 10 11M4 12q6 0 9-6 1 5 7 6M5 13q1 8 7 8t7-8",
  check: "M4 12l5 5L20 6",
  settings:
    "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0M18 17a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0",
  hud: "M3 4h18v16H3zM3 9h18M15 9v11",
};
export function icon(key: keyof typeof paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<path d="' +
    paths[key] +
    '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>';
  return svg;
}
