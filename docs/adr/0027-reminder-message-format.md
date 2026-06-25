# ADR 0027: Include Original Announcement in Reminders

- Status: Accepted
- Date: 2026-06-25

## Context

When a reminder arrives, family members may need to verify the announced service area and wording without searching earlier group messages.

## Decision

Include the original source announcement in every reminder.

For a point-in-time schedule:

> 🤖 Automated water update
>
> 💧 Water should be available now for A 224. Please check the supply.
>
> Original:
> A 205 to A 244
> Pani aj rat 9:30 bajay chalay ga.

For a supply window, state that the announced window starts now and include its full range.

Use the same stored original text that was attached to the schedule. Do not use later unrelated messages as reminder context.

## Consequences

- Reminders remain understandable without conversation history.
- The original text must be retained at least until its reminder reaches a terminal state.
- Reminder messages are longer.
- Retention cleanup must not remove source content needed by a pending reminder.

