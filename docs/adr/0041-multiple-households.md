# ADR 0041: Serve Several Households From One Installation

- Status: Accepted
- Date: 2026-12-31

## Context

ADR 0035 limited the MVP to `A 224`. Neighbours in the same water-management group need the same alerts, and asking each of them to run a Mac and a dedicated WhatsApp account is impractical.

## Approaches

- **One installation, many households (chosen).** Neighbours need only a WhatsApp group. All homes depend on one operator and one WhatsApp account.
- **One installation per household.** Homes are isolated, but each needs its own Mac and WhatsApp account. A single configured household still supports this.

## Decision

- One WhatsApp account and one source group serve up to 30 households. Each household has a home identifier and a family group.
- The parser extracts areas and times without knowing any home. Ingestion then matches the areas against each home using the rules in ADR 0010.
- Schedules, deliveries, and corrections belong to one household, so a correction for one area cannot cancel another home's reminder.
- A household receives nothing until its own delivery test succeeds. `delivery disable` still stops everything.
- Any block letter is recognized. Because chat shorthand such as `raat k 9` looks like a block and number, an unrepeated one or two digit number counts as an area only for a block that has a configured home, and never when a clock marker follows it.

## Consequences

- An account restriction or an offline Mac affects every household.
- The limit of 30 exists because one message is sent per second and reminders are missed after 60 seconds (ADR 0040).
- An announcement for another block, such as `B 100 to B 200`, no longer reaches block A homes as a general announcement.
- A message that gives several areas different times still goes to review.
