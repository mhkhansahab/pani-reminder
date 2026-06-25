# ADR 0033: Use Reply Context for Corrections

- Status: Accepted
- Date: 2026-06-25

## Context

Corrections may be short replies such as `10 bajay chalay ga` and omit the service area, date, or prior schedule. WhatsApp reply metadata can identify the announcement being corrected.

## Decision

- When a source message replies to another source-group message, retrieve the quoted message when available.
- Parse the new message as the authoritative changed content.
- Use the quoted message only to supply missing service-area context and correlate the correction with existing schedules.
- Do not silently copy a missing date or AM/PM context when doing so could change meaning; normal ambiguity rules still apply.
- Forward the correction and include a compact reference to the original announcement.
- Cancel or replace prior reminders only when reply context establishes clear schedule correlation.
- If reply context is unavailable, process the message independently and do not cancel existing reminders unless correlation is otherwise clear.

## Consequences

- Short conversational corrections can update the correct schedule.
- Transport access to quoted messages becomes part of integration testing.
- Reply context improves correlation but does not override exact-time safety rules.
- Source and quoted message relationships must be persisted.

