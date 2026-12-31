import { DateTime } from "luxon";
import {
  PARSER_VERSION,
  type AreaSelector,
  type CandidateInput,
  type EventKind,
  type ParsedMessage,
  type ParsedOccurrence
} from "../domain/types";
import { containsUrduScript, normalizeText } from "./normalize";

const ZONE = "Asia/Karachi" as const;
const DEFAULT_BLOCKS: readonly string[] = ["A"];

const WATER_PATTERN = /\b(pani|water|supply)\b/;
const CANCELLATION_PATTERN = /\b(cancel(?:led)?|mansookh|band|nahi\s+(?:ayega|chalay ga|hoga))\b/;
const DELAY_PATTERN = /\b(delay(?:ed)?|late|der|taakhir|ab\s+.+(?:baje|am|pm))\b/;
const CORRECTION_PATTERN = /\b(correction|corrected|tabdeeli|change(?:d)?|instead|new time)\b/;
const FUTURE_PATTERN =
  /\b(chalay ga|ayega|hoga|aayega|start hoga|shuru hoga|will (?:come|start|run|be available))\b/;
const PAST_PATTERN = /\b(aya tha|aaya tha|chala tha|tha|thi|had come|was available)\b/;
const QUESTION_PATTERN = /\?|^\s*(kya|kab|when|will|is)\b/;
const VAGUE_PERIOD_PATTERN = /\b(morning|afternoon|evening|subah|dopahar|shaam|raat)\b/;

interface ResolvedDate {
  date: DateTime | null;
  reason?: string;
}

interface ClockValue {
  hour: number;
  minute: number;
  dayOffset: number;
}

interface TimeMatch {
  sourceExpression: string;
  startRaw: string;
  endRaw?: string | undefined;
  period?: string | undefined;
  startIndex: number;
  endIndex: number;
}

/** `blocks` are the block letters of the configured homes. */
export function parseCandidate(
  input: CandidateInput,
  blocks: readonly string[] = DEFAULT_BLOCKS
): ParsedMessage {
  const normalizedText = normalizeText(input.originalText);
  const quotedNormalized = input.quoted ? normalizeText(input.quoted.originalText) : "";
  const ownAreas = extractAreas(normalizedText, blocks);
  const base = {
    areas: ownAreas.length > 0 ? ownAreas : extractAreas(quotedNormalized, blocks),
    normalizedText,
    parserVersion: PARSER_VERSION
  };

  if (containsUrduScript(input.originalText)) {
    return {
      ...base,
      status: "low_confidence",
      occurrences: [],
      ambiguityReasons: ["unsupported_language"]
    };
  }

  let eventKind = detectEventKind(normalizedText);
  const hasWater =
    WATER_PATTERN.test(normalizedText) ||
    Boolean(input.quoted && WATER_PATTERN.test(quotedNormalized));
  const hasScheduleClause =
    /\b(aj|kal|today|tomorrow|\d{1,2}[/-]\d{1,2})\b/.test(normalizedText) &&
    /\b\d{1,2}(?::\d{2})?\s*(?:am|pm|subah|dopahar|shaam|raat|baje)?\b/.test(normalizedText);
  const hasAnnouncement = Boolean(
    eventKind !== "new" || FUTURE_PATTERN.test(normalizedText) || hasScheduleClause
  );
  if (eventKind === "new" && input.quoted && hasAnnouncement) eventKind = "correction";
  const isQuestion = QUESTION_PATTERN.test(normalizedText);

  if (!hasWater && eventKind === "new") {
    return {
      ...base,
      status: "irrelevant",
      occurrences: [],
      ambiguityReasons: ["no_water_vocabulary"]
    };
  }

  if (!hasAnnouncement || (isQuestion && !hasDeclarativeAnnouncementClause(normalizedText))) {
    return {
      ...base,
      status: "irrelevant",
      occurrences: [],
      ambiguityReasons: [isQuestion ? "question_or_discussion" : "no_actionable_intent"]
    };
  }

  const date = resolveDate(normalizedText, input.sourceTimestampUtc);
  const timeMatches = extractTimeMatches(normalizedText, blocks);
  const occurrences = timeMatches.map((match) => resolveOccurrence(match, date));
  const ambiguityReasons = new Set<string>();

  if (date.reason) ambiguityReasons.add(date.reason);
  for (const occurrence of occurrences) {
    occurrence.ambiguityReasons.forEach((reason) => ambiguityReasons.add(reason));
  }
  if (occurrences.length === 0) {
    ambiguityReasons.add(
      VAGUE_PERIOD_PATTERN.test(normalizedText) ? "vague_time" : "missing_exact_time"
    );
  }
  if (
    base.areas.length > 1 &&
    occurrences.length > 1 &&
    !hasDeterministicLineAssociation(normalizedText, blocks)
  ) {
    ambiguityReasons.add("ambiguous_area_schedule_association");
  }

  const deduplicated = deduplicateOccurrences(occurrences);
  const lowConfidence = ambiguityReasons.has("ambiguous_area_schedule_association");

  return {
    ...base,
    status: lowConfidence ? "low_confidence" : "actionable",
    eventKind,
    occurrences: deduplicated,
    ambiguityReasons: [...ambiguityReasons]
  };
}

function hasDeclarativeAnnouncementClause(text: string): boolean {
  if (!text.includes("?")) return false;
  return text
    .split(/(?<=\?)|\n/)
    .some((clause) => !clause.includes("?") && FUTURE_PATTERN.test(clause));
}

function detectEventKind(text: string): EventKind {
  if (CANCELLATION_PATTERN.test(text)) return "cancellation";
  if (DELAY_PATTERN.test(text)) return "delay";
  if (CORRECTION_PATTERN.test(text)) return "correction";
  return "new";
}

interface AreaMatch extends AreaSelector {
  startIndex: number;
  endIndex: number;
}

// A number followed by one of these is a clock time or a date, not a house number.
const NOT_A_CLOCK = "(?!\\s*(?:baje|am|pm)\\b|:\\d|[/-]\\d)";
const AREA_PATTERN = new RegExp(
  `\\b([a-z])\\s*(\\d{1,4})\\s*(?:to|se|-)\\s*\\1\\s*(\\d{1,4})\\b` +
    `|\\b([a-z])\\s*(\\d{1,4})\\s*(?:to|se|-)\\s*(\\d{1,4})\\b${NOT_A_CLOCK}` +
    `|\\b([a-z])\\s*(\\d{1,4})\\b${NOT_A_CLOCK}`,
  "g"
);

export function extractAreas(
  text: string,
  blocks: readonly string[] = DEFAULT_BLOCKS
): AreaSelector[] {
  return findAreas(text, blocks).map(({ prefix, start, end, sourceText }) => ({
    prefix,
    start,
    end,
    sourceText
  }));
}

function findAreas(text: string, blocks: readonly string[]): AreaMatch[] {
  const areas: AreaMatch[] = [];
  for (const match of text.matchAll(AREA_PATTERN)) {
    const prefix = (match[1] ?? match[4] ?? match[7] ?? "").toUpperCase();
    const first = Number(match[2] ?? match[5] ?? match[8]);
    const last = Number(match[3] ?? match[6] ?? first);
    // Chat shorthand such as "raat k 9" is not block K. Without a repeated block letter,
    // a one or two digit number counts only for a block that has a configured home.
    const explicit = match[1] !== undefined || first >= 100;
    if (!explicit && !blocks.includes(prefix)) continue;
    areas.push({
      prefix,
      start: Math.min(first, last),
      end: Math.max(first, last),
      sourceText: match[0],
      startIndex: match.index,
      endIndex: match.index + match[0].length
    });
  }
  return areas;
}

function resolveDate(text: string, sourceTimestampUtc: string): ResolvedDate {
  const source = DateTime.fromISO(sourceTimestampUtc, { zone: "utc" }).setZone(ZONE);
  if (!source.isValid) return { date: null, reason: "invalid_source_timestamp" };

  if (/\b(aj|today)\b/.test(text)) {
    return { date: source.startOf("day") };
  }

  if (/\bkal\b/.test(text)) {
    const future = FUTURE_PATTERN.test(text);
    const past = PAST_PATTERN.test(text);
    if (future === past) return { date: null, reason: "ambiguous_kal" };
    return { date: source.plus({ days: future ? 1 : -1 }).startOf("day") };
  }

  if (/\btomorrow\b/.test(text)) return { date: source.plus({ days: 1 }).startOf("day") };
  if (/\byesterday\b/.test(text)) return { date: source.minus({ days: 1 }).startOf("day") };

  const explicit = text.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (explicit) {
    const day = Number(explicit[1]);
    const month = Number(explicit[2]);
    let year = explicit[3] ? Number(explicit[3]) : source.year;
    if (year < 100) year += 2000;
    let candidate = DateTime.fromObject({ year, month, day }, { zone: ZONE }).startOf("day");
    if (!explicit[3] && candidate < source.startOf("day")) {
      candidate = candidate.plus({ years: 1 });
    }
    if (!candidate.isValid) return { date: null, reason: "invalid_explicit_date" };
    return { date: candidate };
  }

  return { date: null, reason: "missing_date" };
}

function extractTimeMatches(text: string, blocks: readonly string[]): TimeMatch[] {
  const areas = findAreas(text, blocks);
  const insideArea = (start: number, end: number): boolean =>
    areas.some((area) => start < area.endIndex && end > area.startIndex);
  const matches: TimeMatch[] = [];
  const occupied: Array<[number, number]> = [];
  const period = "(am|pm|subah|dopahar|shaam|raat)";
  const clock = "(\\d{1,2}(?::\\d{2})?)";
  const rangePattern = new RegExp(
    `\\b${clock}\\s*(?:${period})?\\s*(?:se|to|-)\\s*${clock}\\s*(?:${period})?\\b`,
    "g"
  );

  for (const match of text.matchAll(rangePattern)) {
    if (match.index === undefined) continue;
    if (insideArea(match.index, match.index + match[0].length)) continue;
    const periodValue = match[2] ?? match[4];
    matches.push({
      sourceExpression: match[0],
      startRaw: match[1] ?? "",
      endRaw: match[3],
      period: periodValue,
      startIndex: match.index,
      endIndex: match.index + match[0].length
    });
    occupied.push([match.index, match.index + match[0].length]);
  }

  const pointPattern = new RegExp(`\\b${clock}\\s*(?:${period}|baje)?\\b`, "g");
  for (const match of text.matchAll(pointPattern)) {
    if (match.index === undefined) continue;
    const index = match.index;
    const end = index + match[0].length;
    if (occupied.some(([start, finish]) => index >= start && end <= finish)) continue;
    const raw = match[1] ?? "";
    const numeric = Number(raw.split(":")[0]);
    const hasColon = raw.includes(":");
    const explicitPeriod = match[2];
    const nearby = text.slice(Math.max(0, index - 14), Math.min(text.length, end + 14));
    const nearbyPeriod = nearby.match(/\b(am|pm|subah|dopahar|shaam|raat)\b/)?.[1];
    const hasTimeCue =
      hasColon ||
      Boolean(explicitPeriod ?? nearbyPeriod) ||
      /\bbaje\b/.test(match[0]) ||
      numeric >= 13;
    if (!hasTimeCue) continue;
    if (insideArea(index, end) || isInsideDate(text, index, end)) continue;
    matches.push({
      sourceExpression: match[0],
      startRaw: raw,
      period: explicitPeriod ?? nearbyPeriod,
      startIndex: index,
      endIndex: end
    });
  }
  return matches.sort((a, b) => a.startIndex - b.startIndex);
}

function isInsideDate(text: string, start: number, end: number): boolean {
  const context = text.slice(Math.max(0, start - 3), Math.min(text.length, end + 4));
  return /\d[/-]\d/.test(context);
}

function resolveOccurrence(match: TimeMatch, dateResult: ResolvedDate): ParsedOccurrence {
  const reasons: string[] = [];
  const start = resolveClock(match.startRaw, match.period);
  const end = match.endRaw ? resolveClock(match.endRaw, match.period) : null;
  if (!start) reasons.push("ambiguous_am_pm");
  if (match.endRaw && !end) reasons.push("ambiguous_range_boundary");
  if (!dateResult.date) reasons.push(dateResult.reason ?? "ambiguous_date");

  if (!start || (match.endRaw && !end) || !dateResult.date) {
    return {
      sourceExpression: match.sourceExpression,
      localDate: dateResult.date?.toISODate() ?? null,
      localStartTime: start ? formatClock(start) : null,
      localEndTime: end ? formatClock(end) : null,
      timezone: ZONE,
      startUtc: null,
      endUtc: null,
      precision: "ambiguous",
      confidence: 0.5,
      ambiguityReasons: reasons
    };
  }

  const startDate = dateResult.date.plus({ days: start.dayOffset });
  const startDateTime = startDate.set({ hour: start.hour, minute: start.minute });
  let endDateTime: DateTime | null = null;
  if (end) {
    endDateTime = dateResult.date
      .plus({ days: end.dayOffset })
      .set({ hour: end.hour, minute: end.minute });
    if (endDateTime < startDateTime) {
      reasons.push("range_end_before_start");
      return {
        sourceExpression: match.sourceExpression,
        localDate: startDateTime.toISODate(),
        localStartTime: formatClock(start),
        localEndTime: formatClock(end),
        timezone: ZONE,
        startUtc: null,
        endUtc: null,
        precision: "ambiguous",
        confidence: 0.5,
        ambiguityReasons: reasons
      };
    }
  }

  return {
    sourceExpression: match.sourceExpression,
    localDate: startDateTime.toISODate(),
    localStartTime: formatClock(start),
    localEndTime: end ? formatClock(end) : null,
    timezone: ZONE,
    startUtc: startDateTime.toUTC().toISO(),
    endUtc: endDateTime?.toUTC().toISO() ?? null,
    precision: end ? "window" : "exact",
    confidence: 1,
    ambiguityReasons: []
  };
}

function resolveClock(raw: string, period?: string): ClockValue | null {
  const [hourText, minuteText = "0"] = raw.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59)
    return null;
  if (hour > 23 || hour < 0) return null;
  if (!period && hour >= 13) return { hour, minute, dayOffset: 0 };
  if (!period) return null;

  if (period === "am") {
    if (hour < 1 || hour > 12) return null;
    return { hour: hour === 12 ? 0 : hour, minute, dayOffset: 0 };
  }
  if (period === "pm") {
    if (hour < 1 || hour > 12) return null;
    return { hour: hour === 12 ? 12 : hour + 12, minute, dayOffset: 0 };
  }
  if (period === "subah") {
    if (hour < 1 || hour > 11) return null;
    return { hour, minute, dayOffset: 0 };
  }
  if (period === "dopahar") {
    if (hour === 12) return { hour: 12, minute, dayOffset: 0 };
    if (hour >= 1 && hour <= 4) return { hour: hour + 12, minute, dayOffset: 0 };
    return null;
  }
  if (period === "shaam") {
    if (hour < 4 || hour > 7) return null;
    return { hour: hour + 12, minute, dayOffset: 0 };
  }
  if (period === "raat") {
    if (hour === 12) return { hour: 0, minute, dayOffset: 1 };
    if (hour < 7 || hour > 11) return null;
    return { hour: hour + 12, minute, dayOffset: 0 };
  }
  return null;
}

function formatClock(clock: ClockValue): string {
  return `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`;
}

function deduplicateOccurrences(occurrences: ParsedOccurrence[]): ParsedOccurrence[] {
  const seen = new Set<string>();
  return occurrences.filter((occurrence) => {
    const key = `${occurrence.startUtc ?? occurrence.sourceExpression}|${occurrence.endUtc ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hasDeterministicLineAssociation(text: string, blocks: readonly string[]): boolean {
  const paragraphs = text.split(/\n\s*\n/);
  return paragraphs.every((paragraph) => {
    const areaCount = extractAreas(paragraph, blocks).length;
    const scheduleCount = extractTimeMatches(paragraph, blocks).length;
    return areaCount <= 1 || scheduleCount <= 1;
  });
}
