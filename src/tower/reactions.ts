import type { BreakSpot } from "./visitors";

export type Reaction = { kind: BreakSpot["kind"]; progress: number };

// Fold lines and the warm cut edge stay readable at the same scale as the HUD.
const artwork: Record<Reaction["kind"], string> = {
  library: `
    <path fill="#ad5144" d="M23 35 10 22 10 15 15 10 23 14 31 10 36 15 36 22Z"/>
    <path fill="#f49280" stroke="#ffe3bc" stroke-linejoin="round" stroke-width="1.4" d="M23 32 10 19 10 13 15 8 19 8 23 12 27 8 31 8 36 13 36 19Z"/>
    <path fill="#d96959" d="M23 31V13L35 18Z"/>
    <path fill="#ffd1aa" d="M23 13 15 9 11 14Z"/>`,
  garden: `
    <path stroke="#ffefbd" stroke-width="5" d="M24 34V20"/>
    <path stroke="#578257" stroke-width="3" d="M24 34V20"/>
    <g class="detail" stroke="#fff0bd" stroke-width="1.4" stroke-linejoin="round">
      <path fill="#adc865" d="M24 25 16 24 10 18 9 10 18 12 23 17Z"/>
      <path fill="#8fc380" d="M24 23 25 14 30 8 40 5 39 14 33 21Z"/>
      <path stroke="none" fill="#508456" d="M23 24 11 12 17 23ZM25 22 38 7 38 14 32 20Z"/>
    </g>`,
  tea: `
    <path class="detail" fill="none" stroke="#fff4d5" stroke-width="2.4" stroke-linecap="round" d="M19 12Q15 9 19 5M25 11Q29 8 25 5L25 2"/>
    <path fill="none" stroke="#ffedbc" stroke-width="3" d="M32 19H38V24L31 27"/>
    <path fill="#ffc068" stroke="#ffefc9" stroke-width="1.6" d="M11 16H33L31 27 27 32H17L13 27Z"/>
    <path fill="#d68345" d="M22 19H32L30 27 27 31H22Z"/>
    <ellipse fill="#8f492d" stroke="#fff1cf" stroke-width="1.5" cx="22" cy="16" rx="11" ry="2.6"/>`,
  sofa: `
    <g class="detail">
      <path fill="#ffd578" stroke="#fff1ca" stroke-width="1.6" d="M10 14 17 6 29 5 37 13 38 23 30 32 17 32 10 25Z"/>
      <path fill="#eba455" d="M36 14 37 23 30 31 18 31 29 28Z"/>
      <path stroke="#673b2e" fill="none" stroke-linecap="round" stroke-width="2.3" d="M15 17Q18 11 21 17M26 17Q29 11 32 17"/>
      <path fill="#713e32" d="M17 21H30Q24 34 17 21Z"/>
      <path fill="#f88670" d="M20 25Q24 22 27 25Q24 29 20 25Z"/>
    </g>`,
};

export function drawReaction(
  icon: HTMLElement,
  { kind, progress: t }: Reaction,
) {
  if (icon.dataset.kind !== kind) {
    icon.dataset.kind = kind;
    icon.innerHTML = `<svg viewBox="0 0 48 36" fill="#ffdf92">
      <path d="M5 13 7 18 11 20 7 22 5 27 3 22 0 20 3 18ZM43 1 44 5 48 7 44 9 43 14 41 9 38 7 41 5Z"/>
      ${artwork[kind]}</svg>`;
  }
  icon.style.opacity = String(Math.min(1, t * 6, (1 - t) * 4));
  icon.style.transform = `translate(-50%, ${-95 - t * 60}%) scale(${Math.min(1, 0.55 + t * 3)})`;
  const detail = icon.querySelector<SVGGElement>(".detail");
  if (!detail) return;
  const laugh = Math.sin(t * Math.PI * 6);
  detail.setAttribute(
    "transform",
    kind === "garden"
      ? `translate(24 24) scale(${Math.min(1, 0.12 + t * 2.2)} 1) translate(-24 -24)`
      : kind === "tea"
        ? `translate(${Math.sin(t * Math.PI * 4)} ${3 - t * 6})`
        : `translate(0 ${-3 * Math.abs(laugh)}) rotate(${laugh * 10} 24 18)`,
  );
}
