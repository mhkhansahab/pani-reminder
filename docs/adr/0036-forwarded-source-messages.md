# ADR 0036: Process Forwarded Text as Normal Candidate Input

- Status: Accepted
- Date: 2026-06-25

## Context

Water announcements may be relayed into the source group using WhatsApp's forwarding feature. Excluding forwarded messages could miss valid updates, while trusting their claimed origin would create an unsafe authority assumption.

## Decision

- Process forwarded text messages in the configured source group.
- Apply the same classification, service-area, confidence, date/time, duplicate, and scheduling rules used for ordinary source messages.
- Do not assign extra trust based on the forwarded flag or displayed origin.
- Treat the member who posted the forwarded message as transport metadata only.
- Preserve whether the message was forwarded as audit metadata.
- Do not process forwarded media in the MVP.

## Consequences

- Relayed official announcements remain eligible.
- A forwarded message can still be rejected as irrelevant, ambiguous, stale, or out of area.
- The system cannot verify the authenticity of the message's original author.

