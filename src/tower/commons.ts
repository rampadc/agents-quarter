export const shared = [
  { name: "Lobby & gallery", task: "Plaza entrance · reception" },
  { name: "Coffee hall", task: "Café · communal tables" },
  { name: "Conference centre", task: "Client rooms · presentations" },
  { name: "Staff lounge", task: "Library · garden seating" },
];
export const topFloor = 20;
export const projectFloors = topFloor - shared.length;

// The directory renders from the roof down. Project slots fill from 5F up.
export function projectLocation(index: number) {
  return {
    page: Math.floor(index / projectFloors),
    floor: shared.length + 1 + (index % projectFloors),
  };
}

export function projectIndex(page: number, floor: number) {
  if (floor <= shared.length || floor > topFloor) return -1;
  return page * projectFloors + floor - shared.length - 1;
}
