# ADR 0032: Resolve `Kal` Using Tense Cues

- Status: Accepted
- Date: 2026-06-25

## Context

In Urdu and Roman Urdu, `kal` can mean either yesterday or tomorrow. Treating it as always future could schedule a reminder from a message describing a past event.

## Decision

- Interpret `kal` as tomorrow only when deterministic future-tense cues are present, such as recognized variants of `ayega`, `chalay ga`, or `hoga`.
- Interpret `kal` as yesterday only when deterministic past-tense cues are present.
- If tense is unclear or conflicting, classify the date as ambiguous.
- An ambiguous `kal` date cannot create a reminder.
- An otherwise actionable ambiguous update may still be forwarded with the no-reminder warning from ADR 0004.
- Keep tense vocabulary and spelling variants explicit, versioned, and covered by parser tests.

## Consequences

- The parser avoids a common one-day interpretation error.
- Some short announcements will be forwarded without reminders.
- Classification and date parsing must share normalized tense information.

