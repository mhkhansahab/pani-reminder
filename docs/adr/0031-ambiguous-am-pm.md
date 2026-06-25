# ADR 0031: Do Not Infer AM or PM

- Status: Accepted
- Date: 2026-06-25

## Context

A clock value such as `9:30` is ambiguous without an AM/PM marker, a Roman Urdu period word, or 24-hour notation. Guessing from common supply patterns can create a reminder twelve hours early or late.

## Decision

- Treat bare 12-hour clock values as ambiguous.
- Accept explicit AM/PM markers.
- Accept recognized period words such as `subah`, `dopahar`, `shaam`, and `raat`, including configured spelling variants.
- Accept unambiguous 24-hour values such as `21:30`.
- Do not infer AM or PM from previous announcements, sender identity, service area, or typical water schedules.
- Forward an otherwise actionable ambiguous update with no reminder, following ADR 0004.

Period-word interpretation must be deterministic and covered by parser tests. Boundary terms whose meaning remains unclear must fail safely.

## Consequences

- Twelve-hour interpretation errors are avoided.
- Some valid but underspecified announcements will not receive reminders.
- The parser corpus must include period-word variations and boundary cases.

