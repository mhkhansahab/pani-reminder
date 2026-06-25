# ADR 0001: WhatsApp Group Integration

- Status: Accepted
- Date: 2026-06-25

## Context

The automation must read messages from one WhatsApp group and send messages to another WhatsApp group. The official WhatsApp Business Platform does not support this personal group-to-group workflow.

## Decision

Use unofficial WhatsApp Web automation with a dedicated WhatsApp account added to both groups.

The dedicated account must not be the owner's primary personal account.

## Consequences

- The required group workflow becomes technically possible.
- The session may require QR re-authentication.
- WhatsApp UI or protocol changes may break the integration.
- WhatsApp may restrict or ban the dedicated account.
- The system must detect disconnections and report unhealthy sessions.
- The design must avoid bulk messaging or any groups outside the configured allowlist.

