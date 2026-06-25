# ADR 0005: Send One Reminder at the Scheduled Time

- Status: Accepted
- Date: 2026-06-25

## Context

Multiple reminders may create unnecessary noise in the family group. The core need is to notify family members when the announced water-supply time arrives.

## Decision

Create exactly one reminder for an actionable update with an exact reminder time.

Send the reminder at the scheduled time. Do not send an advance reminder.

Suggested message:

> 💧 Water should be available now. Please check the supply.

## Consequences

- The family group receives fewer automated messages.
- There is no preparation warning before the water arrives.
- Each active schedule has at most one pending reminder.
- The scheduler must prevent the same reminder from being sent more than once.

