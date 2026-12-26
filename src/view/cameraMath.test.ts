import { describe, expect, it } from "vitest";
import { fieldFor } from "../config/maps";
import { fitField, toGround, toScreen } from "./cameraMath";

const field = fieldFor("open", 1);

describe("camera", () => {
  it("finds the same spot on the way back, on wide and tall screens", () => {
    for (const [w, h] of [[1280, 720], [390, 844]] as const) {
      const view = fitField(field, w, h, 60, 100);
      for (const [x, z] of [[0, 0], [-9, 13], [8, -12]] as const) {
        const p = toScreen(view, x, 0, z);
        const back = toGround(view, p.x, p.y);
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.z).toBeCloseTo(z, 6);
      }
    }
  });

  it("puts the gate at the left on wide screens and at the top on tall ones", () => {
    const wide = fitField(field, 1280, 720, 60, 100);
    expect(toScreen(wide, 0, 0, 14).x).toBeLessThan(toScreen(wide, 0, 0, -14).x);
    const tall = fitField(field, 390, 844, 60, 100);
    expect(toScreen(tall, 0, 0, 14).y).toBeLessThan(toScreen(tall, 0, 0, -14).y);
  });
});
