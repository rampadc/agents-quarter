import type { Camera, Group, Mesh, Vector3 } from "three";

export interface OrbitBody {
  name: string;
  mesh: Mesh;
  status: "empty" | "orbit" | "forming" | "absorbing" | "completed";
}

export function planetLifecycle(parent: Group): {
  readonly bodies: OrbitBody[];
  positionAt(point: Vector3, phase: number): Vector3;
  readonly progress: number;
  readonly playing: boolean;
  start(kind: "forming" | "absorbing", seconds: number, target: OrbitBody): void;
  advance(seconds: number): void;
  render(camera: Camera, height: number, visible: boolean, immersion?: number): void;
};
