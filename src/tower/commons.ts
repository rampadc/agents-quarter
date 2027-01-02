export const shared = [
  { name: "Lobby & gallery", task: "Plaza entrance · reception" },
  { name: "Coffee hall", task: "Café · communal tables" },
  { name: "Conference centre", task: "Client rooms · presentations" },
  { name: "Staff lounge", task: "Library · garden seating" },
];
export const observatoryFloor = 21;
export const observatoryListing = { name: "Observatory", task: "Remote agents", lit: true };
export const topFloor = observatoryFloor;
export const projectFloors = topFloor - 1 - shared.length;

// The directory renders from the roof down. Project slots fill from 5F up.
export function projectLocation(index: number) {
  return {
    page: Math.floor(index / projectFloors),
    floor: shared.length + 1 + (index % projectFloors),
  };
}

export function projectIndex(page: number, floor: number) {
  if (floor <= shared.length || floor >= observatoryFloor) return -1;
  return page * projectFloors + floor - shared.length - 1;
}
