import { DateTime } from "luxon";
import { homeLabel, type Home } from "../domain/home";
import type { EventKind, ParsedMessage, ParsedOccurrence } from "../domain/types";

const HEADER = "🤖 Automated water update";
const ZONE = "Asia/Karachi";

function eventLabel(eventKind: EventKind | undefined): string {
  switch (eventKind) {
    case "correction":
      return "Correction";
    case "delay":
      return "Delay";
    case "cancellation":
      return "Cancellation";
    default:
      return "Water update";
  }
}

function formatOccurrence(occurrence: ParsedOccurrence, now: Date): string {
  if (!occurrence.startUtc) return `Unresolved: ${occurrence.sourceExpression}`;
  const start = DateTime.fromISO(occurrence.startUtc, { zone: "utc" }).setZone(ZONE);
  const today = DateTime.fromJSDate(now).setZone(ZONE).startOf("day");
  const day = start.startOf("day");
  const dateLabel = day.equals(today)
    ? "Today"
    : day.equals(today.plus({ days: 1 }))
      ? "Tomorrow"
      : start.toFormat("dd LLL yyyy");
  if (occurrence.endUtc) {
    const end = DateTime.fromISO(occurrence.endUtc, { zone: "utc" }).setZone(ZONE);
    return `${dateLabel}, ${start.toFormat("h:mm a")}–${end.toFormat("h:mm a")} supply window`;
  }
  return `${dateLabel} at ${start.toFormat("h:mm a")}`;
}

export function formatFamilyUpdate(
  home: Home,
  parsed: ParsedMessage,
  originalText: string,
  now: Date
): string {
  const lines = [HEADER, "", `💧 ${eventLabel(parsed.eventKind)} for ${homeLabel(home)}`];
  const exact = parsed.occurrences.filter((occurrence) => occurrence.startUtc);
  const ambiguous =
    parsed.occurrences.some((occurrence) => !occurrence.startUtc) || exact.length === 0;

  if (parsed.eventKind === "cancellation") {
    lines.push("The referenced water schedule was cancelled.");
  } else if (exact.length > 0) {
    lines.push(...exact.map((occurrence) => `• ${formatOccurrence(occurrence, now)}`));
  }
  if (ambiguous) {
    lines.push("⚠️ Exact time was not provided, so no reminder was scheduled.");
  }
  lines.push("", "Original:", originalText);
  return lines.join("\n");
}

export function formatReminder(
  home: Home,
  occurrence: ParsedOccurrence,
  originalText: string
): string {
  const lines = [HEADER, ""];
  if (occurrence.endUtc && occurrence.startUtc) {
    const start = DateTime.fromISO(occurrence.startUtc, { zone: "utc" }).setZone(ZONE);
    const end = DateTime.fromISO(occurrence.endUtc, { zone: "utc" }).setZone(ZONE);
    lines.push(
      `💧 The announced water-supply window for ${homeLabel(home)} starts now (${start.toFormat(
        "h:mm a"
      )}–${end.toFormat("h:mm a")}). Please check the supply.`
    );
  } else {
    lines.push(`💧 Water should be available now for ${homeLabel(home)}. Please check the supply.`);
  }
  lines.push("", "Original:", originalText);
  return lines.join("\n");
}

export function formatTestMessage(home: Home, now: Date): string {
  return [
    HEADER,
    "",
    `✅ Test delivery for ${homeLabel(home)}`,
    `Sent from the local automation setup at ${DateTime.fromJSDate(now)
      .setZone(ZONE)
      .toFormat("dd LLL yyyy, h:mm:ss a")}.`,
    "No water schedule was created."
  ].join("\n");
}
