import type { PresetName } from "../../server/guide-provider";

export const workModes = {
  engineering: { label: "Engineering", role: "Pair reviewer", preset: "standard" },
  verification: { label: "Verification", role: "Test reader", preset: "standard" },
  incident: { label: "Incident review", role: "Incident scribe", preset: "deep" },
  architecture: { label: "Architecture", role: "Design reviewer", preset: "deep" },
} as const satisfies Record<string, { label: string; role: string; preset: PresetName }>;
export type WorkMode = keyof typeof workModes;
export const presetLabels: Record<PresetName, string> = { quick: "Quick", standard: "Standard", deep: "Deep" };
export const looks = { Sage: 0x57765d, Rust: 0xb95327, Felt: 0x536e82, Amber: 0xb98a3f } as const;

/** One companion for the whole building. Only this is carried from floor to floor. */
export type GuidePreferences = {
  name: string;
  clothes: number;
  /** Used everywhere when set. */
  override: PresetName | null;
  /** The kind of work you say each floor does. */
  floors: Record<string, WorkMode>;
};
export const defaultGuide: GuidePreferences = { name: "Juno", clothes: looks.Sage, override: null, floors: {} };

/** Which role and preset apply here, and why. Going somewhere never asks a model anything. */
export function resolveProfile(place: { inLobby: boolean; projectId: string | null }, preferences: GuidePreferences) {
  const lobby = place.inLobby || !place.projectId;
  const chosen = lobby ? undefined : preferences.floors[place.projectId!];
  const mode = workModes[chosen ?? "engineering"];
  const role = lobby ? "Concierge" : mode.role;
  const usual: PresetName = lobby ? "quick" : mode.preset;
  if (preferences.override)
    return { role, preset: preferences.override, reason: `You chose ${presetLabels[preferences.override]} for every floor. This one would use ${presetLabels[usual]}.` };
  const reason = lobby ? "The lobby only shows totals for each floor."
    : chosen ? `You set this floor to ${mode.label}.` : "Every floor starts as Engineering.";
  return { role, preset: usual, reason };
}

export function parseGuide(saved: unknown): GuidePreferences {
  if (!saved || typeof saved !== "object") return defaultGuide;
  const { name, clothes, override, floors } = saved as Partial<Record<keyof GuidePreferences, unknown>>;
  return {
    name: typeof name === "string" && name.trim() ? name.trim().slice(0, 24) : defaultGuide.name,
    clothes: Object.values<unknown>(looks).includes(clothes) ? (clothes as number) : defaultGuide.clothes,
    override: typeof override === "string" && Object.hasOwn(presetLabels, override) ? (override as PresetName) : null,
    floors: Object.fromEntries(Object.entries(floors && typeof floors === "object" ? floors : {})
      .filter((entry): entry is [string, WorkMode] => typeof entry[1] === "string" && Object.hasOwn(workModes, entry[1]))),
  };
}

const storageKey = "quarter-guide";
export function readGuide(): GuidePreferences {
  try {
    return parseGuide(JSON.parse(localStorage.getItem(storageKey) ?? "null"));
  } catch {
    return defaultGuide;
  }
}
export function saveGuide(preferences: GuidePreferences) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(preferences));
  } catch {
    // Without storage the companion is new each time.
  }
}
