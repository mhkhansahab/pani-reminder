import { createHash } from "node:crypto";

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function redactId(value: string): string {
  const hash = sha256(value);
  return `${hash.slice(0, 6)}…${hash.slice(-4)}`;
}
