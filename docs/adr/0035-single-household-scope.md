# ADR 0035: Keep the MVP Single-Household

- Status: Superseded by [ADR 0041](0041-multiple-households.md)
- Date: 2026-06-25

## Context

Supporting several homes, source groups, or destination groups would introduce routing rules, configuration ownership, isolation, and more complex schedule correlation before those needs exist.

## Decision

The MVP supports exactly:

- One dedicated WhatsApp account
- One configured source group
- One configured family group
- One home identifier: `A 224`
- One domain timezone: `Asia/Karachi`

Keep core entities such as messages, service areas, schedules, and deliveries separately modeled so future routing can be added without rewriting parsing logic. Do not expose multi-household configuration or tenant concepts in the MVP.

## Consequences

- Setup and operational behavior remain simple.
- A second household requires a deliberate product and data-model extension.
- Internal identifiers should not assume that `A 224` is globally hard-coded into parser logic.

