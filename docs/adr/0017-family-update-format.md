# ADR 0017: Format Family Updates with Interpretation and Original Text

- Status: Accepted
- Date: 2026-06-25

## Context

Family members need a concise schedule, while the original announcement must remain visible so they can verify the automation's interpretation.

## Decision

Format an exact actionable update as:

> 💧 Water update for A 224
> Expected: Today at 9:30 PM
>
> Original:
> A 205 to A 244
> Pani aj rat 9:30 bajay chalay ga.

Formatting rules:

- Show the configured home identifier.
- Display the interpreted schedule in clear English using `Asia/Karachi`.
- Preserve the original source text exactly.
- Do not include the source sender's phone number.
- For a time range, label it as a supply window and show both endpoints.
- For an ambiguous schedule, replace the expected time with the warning defined in ADR 0004.
- For a correction, delay, or cancellation, label the event type clearly.

## Consequences

- Family members can quickly understand and verify each update.
- Messages are longer than direct forwarding.
- Rendering must be tested for multiline and unusual source text.

