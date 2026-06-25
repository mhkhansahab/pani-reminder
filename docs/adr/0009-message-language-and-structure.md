# ADR 0009: Parse Roman Urdu Water Announcements

- Status: Accepted
- Date: 2026-06-25

## Context

A representative source message is:

> A 205 to A 244
> Pani aj rat 9:30 bajay chalay ga.

Message wording and spelling may vary. The announcement contains both a service-area range and a relative schedule.

## Decision

The initial parser must support Roman Urdu water announcements and common spelling variations.

For the representative message, extract:

- Service area start: `A 205`
- Service area end: `A 244`
- Relative date: `aj` (today)
- Period: `rat` (night)
- Time: `9:30`
- Resolved time: `21:30` on the message's local calendar date
- Event type: new water-supply schedule

Resolve relative dates from the source message timestamp using the configured local timezone. Preserve the original message unchanged when forwarding.

The parser should normalize whitespace and case for interpretation without modifying the stored original text.

## Consequences

- Classification cannot depend on one exact sentence or spelling.
- The message timestamp and timezone are required for correct parsing.
- Service-area extraction must be modeled separately from schedule extraction.
- Additional real message samples will be needed for parser tests.

