# ADR 0037: Accept Schedules with No Minimum Lead Time

- Status: Accepted
- Date: 2026-06-25

## Context

Some water announcements may arrive shortly before the announced supply time. Rejecting them because of a fixed minimum lead time would suppress useful family updates.

## Decision

- Forward an eligible actionable update immediately, even when its schedule is only seconds or minutes away.
- Create its reminder if the resolved scheduled instant is still in the future when the reminder record is committed.
- Recheck time and schedule state immediately before delivery.
- The first send attempt may start within the 60-second scheduler tolerance defined in ADR 0040.
- If processing begins after that tolerance, apply ADR 0011 and mark the reminder missed.

## Consequences

- Last-minute announcements remain useful.
- Very short delays in parsing or persistence can cause the reminder to be marked missed.
- Clock comparisons must use one trusted application time source and UTC instants.
