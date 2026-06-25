# ADR 0039: Limit MVP Parsing to Roman Urdu and English

- Status: Accepted
- Date: 2026-06-25

## Context

The known source-message format uses Roman Urdu, and wording may also include English. Supporting Urdu script before collecting real examples would broaden normalization, vocabulary, and test requirements without evidence that it is needed.

## Decision

- Support Roman Urdu and English text in the MVP.
- Support messages that mix Roman Urdu and English.
- Detect Urdu-script text but do not classify it as actionable in the MVP.
- Store Urdu-script candidates in the local review queue with an unsupported-language reason.
- Add Urdu-script parsing only after collecting representative real messages and expected interpretations.
- Preserve the original Unicode text unchanged in protected review storage.

## Consequences

- The initial parser remains focused and testable.
- A valid Urdu-script announcement will not be forwarded or scheduled initially.
- Language detection and unsupported-language diagnostics are still required.

