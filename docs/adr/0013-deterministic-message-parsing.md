# ADR 0013: Use Deterministic Parsing Before AI

- Status: Accepted
- Date: 2026-06-25

## Context

Roman Urdu announcements may vary in spelling and sentence structure. Incorrect interpretation can create false family alerts or reminders. An AI dependency would add cost, latency, privacy exposure, and non-deterministic behavior.

## Decision

Use deterministic classification and parsing for the MVP.

- Normalize case, spacing, punctuation, and known Roman Urdu spelling variations.
- Use explicit patterns and domain rules to detect water announcements, service areas, dates, times, ranges, corrections, delays, and cancellations.
- Require a confident actionable classification before forwarding.
- Require an exact parsed future time before scheduling a reminder.
- Store unrecognized or low-confidence candidate messages for review.
- Do not forward or schedule from low-confidence results.
- Build parser tests from anonymized real source-message samples.
- Consider an AI fallback only after reviewing actual parser failures.

## Consequences

- Behavior is predictable, testable, and inexpensive.
- New message formats may initially be missed.
- Parser rules and tests must evolve from real examples.
- Source-group message content remains local in the MVP.

