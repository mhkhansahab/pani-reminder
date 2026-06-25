# ADR 0014: Review Low-Confidence Messages Locally

- Status: Accepted
- Date: 2026-06-25

## Context

Deterministic parsing will occasionally reject unfamiliar message formats. Sending uncertain results to WhatsApp would create noise and could expose internal diagnostics.

## Decision

Store low-confidence messages in the local application database for later review.

For each rejected candidate, retain:

- WhatsApp message identifier
- Source timestamp
- Sender identifier
- Original text
- Normalized text
- Classification or parsing failure reason
- Parser version
- Review status

Provide a local CLI command to list unreviewed messages. Do not create a separate WhatsApp review group and do not forward rejected messages to the family group.

Avoid printing full message text in routine production logs.

## Consequences

- Parser failures can be studied without disturbing family members.
- Review requires access to the runtime host.
- Stored messages are sensitive local data and need restricted file permissions and a retention policy.

