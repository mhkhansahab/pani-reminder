# ADR 0034: Send Corrections After Reminder Delivery

- Status: Accepted
- Date: 2026-06-25

## Context

An announcement may be edited, corrected, delayed, or cancelled after its reminder has already reached the family group. Removing or rewriting previously sent WhatsApp messages is unreliable and would obscure what occurred.

## Decision

- Send a new, clearly labelled correction, delay, or cancellation to the family group immediately.
- Do not delete or edit earlier family updates or reminders.
- State that the new message supersedes the previous announcement when correlation is clear.
- Create a new reminder only when the revision contains a new exact future time.
- If the revised time is already past, apply ADR 0011 and do not send a late reminder.
- Preserve the revision relationship in the audit data.

## Consequences

- Family members receive the latest known information.
- Conversation history may show both obsolete and corrected messages.
- Clear labels and correlation wording are required to reduce confusion.
- Delivery state must allow a completed schedule to receive later revisions.

