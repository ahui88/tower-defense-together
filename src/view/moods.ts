// MOODS: the light of a match. It changes how things look, never how they play.

export type MoodId = "day" | "evening" | "storm" | "night";
export const MOOD_IDS: MoodId[] = ["day", "evening", "storm", "night"];
export const isMoodId = (value: unknown): value is MoodId => MOOD_IDS.includes(value as MoodId);

export interface Mood {
  name: string;
  /** Color behind everything. */
  back: string;
  sky: string;
  skyPower: number;
  /** Light that comes back up from the ground. */
  ground: string;
  sun: string;
  sunPower: number;
  /** Where the light comes from. A low sun throws long shadows. */
  sunFrom: [x: number, y: number, z: number];
  /** 0 = black shadows, 1 = none. */
  shadows: number;
  /** How far fire and magic light things up. */
  fire: number;
  isRaining: boolean;
  /** Extra light on people, so they never get lost. */
  people: number;
  /** How bright smoke looks. */
  smoke: number;
}

export const MOODS: Record<MoodId, Mood> = {
  day: {
    name: "Day", back: "#8fcdf0", sky: "#f4f8ff", skyPower: 0.62, ground: "#8a8a72",
    sun: "#fff3dc", sunPower: 0.78, sunFrom: [0.5, 1, 0.35], shadows: 0.35, fire: 0.45, isRaining: false, people: 0.06, smoke: 1,
  },
  evening: {
    name: "Evening", back: "#e0a070", sky: "#a99cc4", skyPower: 0.5, ground: "#6a5348",
    sun: "#ffa85c", sunPower: 1.0, sunFrom: [-0.95, 0.75, 0.45], shadows: 0.3, fire: 0.85, isRaining: false, people: 0.08, smoke: 0.82,
  },
  storm: {
    name: "Storm", back: "#59656e", sky: "#a3b4c0", skyPower: 0.62, ground: "#4e5650",
    sun: "#b9c8d4", sunPower: 0.2, sunFrom: [0.3, 1, 0.2], shadows: 0.6, fire: 0.85, isRaining: true, people: 0.1, smoke: 0.66,
  },
  night: {
    name: "Night", back: "#0f1a30", sky: "#6a86c8", skyPower: 0.4, ground: "#26304a",
    sun: "#a5c0ff", sunPower: 0.42, sunFrom: [-0.45, 1, 0.5], shadows: 0.35, fire: 1.25, isRaining: false, people: 0.17, smoke: 0.42,
  },
};
