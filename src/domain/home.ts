import type { AreaSelector } from "./types";

export interface Home {
  prefix: string;
  number: number;
}

const HOME_PATTERN = /^([a-z])\s*-?\s*(\d{1,4})$/i;

export function parseHome(value: string): Home {
  const match = HOME_PATTERN.exec(value.trim());
  const number = Number(match?.[2]);
  if (!match?.[1] || number < 1) {
    throw new Error("Home must be one block letter and a house number, such as A-224");
  }
  return { prefix: match[1].toUpperCase(), number };
}

/** Stable identifier used in the database, such as `a-224`. */
export function homeId(home: Home): string {
  return `${home.prefix.toLowerCase()}-${home.number}`;
}

export function homeLabel(home: Home): string {
  return `${home.prefix} ${home.number}`;
}

/** An announcement that names no area is general and applies to every home. */
export function areasApplyToHome(areas: AreaSelector[], home: Home): boolean {
  if (areas.length === 0) return true;
  return areas.some(
    (area) => area.prefix === home.prefix && home.number >= area.start && home.number <= area.end
  );
}
