import { describe, expect, it } from "vitest";
import { parseCandidate } from "../src/parser/parser";

const SOURCE_TIME = "2026-06-25T12:00:00.000Z";

function parse(text: string) {
  return parseCandidate({
    messageKey: "message-1",
    originalText: text,
    sourceTimestampUtc: SOURCE_TIME,
    isForwarded: false
  });
}

describe("deterministic parser", () => {
  it("parses the representative A 205-A 244 announcement", () => {
    const result = parse("A 205 to A 244\nPani aj rat 9:30 bajay chalay ga.");
    expect(result.status).toBe("actionable");
    expect(result.appliesToHome).toBe(true);
    expect(result.eventKind).toBe("new");
    expect(result.occurrences).toHaveLength(1);
    expect(result.occurrences[0]?.startUtc).toBe("2026-06-25T16:30:00.000Z");
    expect(result.occurrences[0]?.localStartTime).toBe("21:30");
  });

  it("recognizes joined and dashed home IDs", () => {
    expect(parse("A224 pani aj 9 pm chalay ga").appliesToHome).toBe(true);
    expect(parse("a-224 water today 21:00 will start").appliesToHome).toBe(true);
  });

  it("rejects a clearly out-of-area announcement", () => {
    const result = parse("A 100 to A 200\nPani aj raat 9 baje chalay ga");
    expect(result.status).toBe("actionable");
    expect(result.appliesToHome).toBe(false);
  });

  it("ignores irrelevant water discussion and questions", () => {
    expect(parse("water pressure is low").status).toBe("irrelevant");
    expect(parse("Pani kab ayega?").status).toBe("irrelevant");
  });

  it("forwards an actionable message with no exact time as ambiguous", () => {
    const result = parse("Pani aj raat chalay ga");
    expect(result.status).toBe("actionable");
    expect(result.occurrences).toHaveLength(0);
    expect(result.ambiguityReasons).toContain("vague_time");
  });

  it("resolves a morning supply window", () => {
    const result = parse("Pani aj 7 se 9 subah chalay ga");
    expect(result.occurrences[0]).toMatchObject({
      precision: "window",
      startUtc: "2026-06-25T02:00:00.000Z",
      endUtc: "2026-06-25T04:00:00.000Z"
    });
  });

  it("does not infer AM or PM for a bare 12-hour time", () => {
    const result = parse("Pani aj 9:30 baje chalay ga");
    expect(result.occurrences[0]?.startUtc).toBeNull();
    expect(result.occurrences[0]?.ambiguityReasons).toContain("ambiguous_am_pm");
  });

  it("resolves kal only from a clear tense cue", () => {
    expect(parse("Pani kal 9 pm chalay ga").occurrences[0]?.startUtc).toBe(
      "2026-06-26T16:00:00.000Z"
    );
    expect(parse("Pani kal 9 pm").ambiguityReasons).toContain("ambiguous_kal");
  });

  it("sends Urdu script to review", () => {
    const result = parse("پانی آج رات 9 بجے آئے گا");
    expect(result.status).toBe("low_confidence");
    expect(result.ambiguityReasons).toContain("unsupported_language");
  });

  it("deduplicates repeated exact times in one message", () => {
    const result = parse("Pani aj 9 pm aur 9 pm chalay ga");
    expect(result.occurrences).toHaveLength(1);
  });

  it("parses cancellation as actionable without inventing a reminder", () => {
    const result = parse("Aj ka pani schedule cancelled");
    expect(result.eventKind).toBe("cancellation");
    expect(result.status).toBe("actionable");
    expect(result.occurrences).toHaveLength(0);
  });

  it("uses reply context for area and correction intent but not date guessing", () => {
    const result = parseCandidate({
      messageKey: "reply",
      originalText: "aj raat 10 baje chalay ga",
      sourceTimestampUtc: SOURCE_TIME,
      isForwarded: false,
      quoted: {
        messageKey: "original",
        originalText: "A 205 to A 244\nPani aj raat 9 baje chalay ga"
      }
    });
    expect(result.eventKind).toBe("correction");
    expect(result.appliesToHome).toBe(true);
    expect(result.occurrences[0]?.startUtc).toBe("2026-06-25T17:00:00.000Z");

    const missingDate = parseCandidate({
      messageKey: "reply-2",
      originalText: "raat 10 baje chalay ga",
      sourceTimestampUtc: SOURCE_TIME,
      isForwarded: false,
      quoted: {
        messageKey: "original",
        originalText: "A 205 to A 244\nPani aj raat 9 baje chalay ga"
      }
    });
    expect(missingDate.occurrences[0]?.startUtc).toBeNull();
    expect(missingDate.ambiguityReasons).toContain("missing_date");
  });
});
