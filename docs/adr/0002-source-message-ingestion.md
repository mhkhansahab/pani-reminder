# ADR 0002: Source Message Ingestion

- Status: Accepted
- Date: 2026-06-25

## Context

Water updates may be posted by different members of the water-management group. Restricting ingestion to specific senders could miss valid updates.

## Decision

Listen to every new text message in the configured source group, regardless of sender.

Each message is only an input candidate. A separate classification step decides whether it is a water update and whether an action should be taken.

For the initial version:

- Process text messages.
- Ignore media, reactions, calls, membership events, and other system events.
- Ignore messages sent by the automation account itself.
- Do not process messages from any group except the configured source group.

## Consequences

- Valid updates from unexpected senders are not missed.
- Unrelated conversation must be filtered accurately.
- Sender identity can be retained as metadata for auditing, but does not control eligibility.
- False-positive protection must be handled by classification and confirmation rules.

