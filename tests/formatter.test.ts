import { describe, expect, it } from "vitest";
import { formatFamilyUpdate, formatReminder, formatTestMessage } from "../src/format/formatter";
import { parseCandidate } from "../src/parser/parser";

const home = { prefix: "A", number: 224 };

describe("outgoing formatting", () => {
  const original = "A 205 to A 244\nPani aj rat 9:30 bajay chalay ga.";
  const parsed = parseCandidate({
    messageKey: "one",
    originalText: original,
    sourceTimestampUtc: "2026-06-25T12:00:00.000Z",
    isForwarded: false
  });

  it("adds disclosure, interpretation, and unchanged source text", () => {
    const body = formatFamilyUpdate(home, parsed, original, new Date("2026-06-25T12:00:00.000Z"));
    expect(body).toContain("🤖 Automated water update");
    expect(body).toContain("Today at 9:30 PM");
    expect(body.endsWith(original)).toBe(true);
  });

  it("includes the original announcement in reminders", () => {
    const occurrence = parsed.occurrences[0];
    expect(occurrence).toBeDefined();
    const body = formatReminder(home, occurrence!, original);
    expect(body).toContain("Water should be available now for A 224");
    expect(body.endsWith(original)).toBe(true);
  });

  it("clearly labels setup tests", () => {
    expect(formatTestMessage(home, new Date("2026-06-25T12:00:00.000Z"))).toContain(
      "Test delivery"
    );
  });
});
