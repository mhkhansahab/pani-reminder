# ADR 0021: Keep Administration Out of WhatsApp

- Status: Accepted
- Date: 2026-06-25

## Context

Allowing group members to issue commands would require authorization, command parsing, conflict handling, and safeguards against accidental configuration changes.

## Decision

Do not support administrative commands through WhatsApp in the MVP.

- The source group is read-only from the automation's perspective.
- The family group receives updates and reminders but does not control the automation.
- Ignore replies, mentions, and command-like messages in the family group.
- Perform configuration, review, health checks, and maintenance through local CLI commands on the runtime host.
- Do not expose an HTTP administration endpoint in the MVP.

## Consequences

- The attack surface and authorization model remain small.
- Administration requires access to the runtime PC.
- Remote family members cannot cancel or modify reminders through WhatsApp.

