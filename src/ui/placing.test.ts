import { describe, expect, it } from "vitest";
import { fieldFor } from "../config/maps";
import { snap, wallBetween } from "./placing";

const field = fieldFor("open", 1);

describe("placing", () => {
  it("centers the tower on the mouse and stays on the field", () => {
    expect(snap(field, 10_000, 10_000)).toEqual({ x: 9, y: 9 });
    expect(snap(field, 10_400, 10_600)).toEqual({ x: 9, y: 10 });
    expect(snap(field, -1_000, 1_400)).toEqual({ x: 0, y: 0 });
    expect(snap(field, -9_000, 10_000)).toBeNull();
  });

  it("draws walls along the longer direction", () => {
    expect(wallBetween({ x: 4, y: 8 }, { x: 9, y: 9 })).toEqual([{ x: 4, y: 8 }, { x: 6, y: 8 }, { x: 8, y: 8 }]);
    expect(wallBetween({ x: 4, y: 8 }, { x: 4, y: 4 })).toEqual([{ x: 4, y: 8 }, { x: 4, y: 6 }, { x: 4, y: 4 }]);
    expect(wallBetween({ x: 4, y: 8 }, { x: 4, y: 8 })).toEqual([{ x: 4, y: 8 }]);
  });

  it("keeps its direction once the wall has one", () => {
    expect(wallBetween({ x: 4, y: 8 }, { x: 12, y: 10 }, "along")).toEqual([{ x: 4, y: 8 }, { x: 4, y: 10 }]);
  });
});
