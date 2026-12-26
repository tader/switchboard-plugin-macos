---
title: Apple Reminders
services: [apple-reminders]
---

# Apple Reminders

## Approve local access

Ask the Mac administrator to install and approve the external program for this plugin and your Switchboard user ID. The program runs with the server account’s full permissions, including access to files and networks. Both the local policy and the plugin permissions must allow the actions you choose.

Connect with **Local program**. Leave optional actions off for read access. Enable **write** to make changes. If the local program changes, have the administrator verify its files and update approval before reconnecting. Check the app before retrying an interrupted operation.

The Apple Reminders plugin exposes the reminders belonging to the macOS user running Switchboard. It uses Apple's EventKit framework on the Mac running Switchboard.

The first connection asks macOS for full Reminders access. If the prompt cannot appear, or access was previously denied, open **System Settings → Privacy & Security → Reminders** and allow **Switchboard Apple Reminders**.

> [!IMPORTANT]
> Run Switchboard in the logged-in user's session, for example from Terminal or a per-user LaunchAgent. A system daemon does not share the user's graphical session and may be unable to show the privacy prompt or access that user's reminders.

The administrator uses Xcode Command Line Tools to build the EventKit helper before approving it.

Available operations list reminder lists, list or fetch reminders, create reminders, update their title, notes, list, due date, completion state or priority, and delete reminders. Due dates use ISO 8601 date-times; set `notes` or `dueDate` to `null` to clear it. EventKit priorities are `0` (none), `1` (high), `5` (medium), and `9` (low).

List operations return at most 100 items in an `items` array. When more results exist, send the returned `nextToken` with the same filters to fetch the next page. `pageSize` can request a smaller page.

`GET /reminders` accepts `hideCompleted=true`, a `listId`, and ISO 8601 comparison filters: `dueDateLt`, `dueDateLte`, `dueDateGt`, `dueDateGte`, plus the equivalent `completionDate…` parameters. The `due` shortcut accepts `overdue`, `today`, `tomorrow`, or `next7Days`; these windows use the Mac's local time, and `overdue` excludes completed reminders.
