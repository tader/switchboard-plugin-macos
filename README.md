# macOS plugins for Switchboard

Local Apple Reminders, Apple Mail and Apple Calendar integrations for [Switchboard](https://github.com/tader/switchboard). Run them on a Mac, directly or through a Switchboard peer. There are no npm runtime dependencies.

> **AI authorship disclosure:** OpenAI Codex wrote the new implementation, tests and documentation at Thomas de Ruiter's request. Reminders was moved from Switchboard. The code has not been independently reviewed by a human. Validation and remaining gaps are recorded below and in [VALIDATION.md](VALIDATION.md).

## Install

In **Plugins → Install from GitHub**, enter:

```text
tader/switchboard-plugin-macos
```

Switchboard installs all three plugins from `plugins/`. To install one plugin, use its folder URL, for example:

```text
https://github.com/tader/switchboard-plugin-macos/tree/main/plugins/apple-mail
```

All plugins need macOS, Node 24+, the logged-in user's graphical session and Xcode Command Line Tools (`xcode-select --install`). Mail and Calendar target macOS 14+. Reminders retains its existing compatibility fallback. A per-user LaunchAgent works; a system daemon or Linux/Docker host cannot use this Mac's local data. Install on the Mac's peer when the main Switchboard runs elsewhere.

| Plugin | Connection | Capabilities |
|---|---|---|
| [Apple Reminders](plugins/apple-reminders/docs/setup.md) | This Mac; full Reminders access | Lists, filtered/paginated reminders, create, update, complete and delete |
| [Apple Mail](plugins/apple-mail/docs/setup.md) | One email address configured in Mail; Automation permission | Nested mailboxes, filtered/paginated message reads, drafts, sends/replies, read/flag state and same-account moves |
| [Apple Calendar](plugins/apple-calendar/docs/setup.md) | This Mac; full Calendar access | Calendars and bounded occurrence reads; create recurring series, update/delete one occurrence or future occurrences; read invitation status |

## Provision a local program

Switchboard runs the plugin description in isolation. A separate local program performs approved operations. **The program runs with the server account’s full permissions.** Review the source, native helpers, scripts and every imported module before installation. Only use a trusted checkout of the matching release and a protected destination outside the installed plugin folder.

1. Run `npm run build:helpers` on the Mac using a clean checkout with no prior build cache. This compiles the three Swift helpers without contacting the apps.
2. Run `node scripts/bridge.js apple-calendar /absolute/new-directory LOCAL_USER_ID read`. Use a new directory for each plugin. Substitute `apple-mail` or `apple-reminders` as appropriate. Add `write` to allow changes, and `send` only for messages and replies. The script creates the directory and prints a policy entry. Verify the generated files and digest independently.
3. Put that entry in the `bridges` array of `isolated-private/plugin-resources.json` inside the data directory. Keep other resource entries. Only administrators should be able to change the program directory, parent directories or policy. For another trusted owner add a separate decision for that owner with the same verified directory and digest.
4. Approve the matching plugin actions in Switchboard. Connect with **Local program**. Begin with read access and check the selected local account. Choose optional actions only when needed. macOS can request full app access even for a read-only connection.
5. For a program update, prepare a new directory and review its digest, update the local policy and reconnect. Removing approval stops new calls and interrupts active work. Independent processes can survive and previously submitted changes may still complete. Check the app before retrying.

## Existing connections

Back up the data directory, secret key and operation ledgers. Keep old connections. Follow Switchboard’s offline migration procedure for each eligible local connection after approving the bridge. Use the `bridge` transition with the new package `digest` and approved directory `sha256`. For Calendar and Reminders set `method` to `eventkit` and `localId` to `local`. For Mail set `method` to `automation` and omit `localId`. Verify the original account with a read before reconnecting to enable changes. The host can preserve the original connection ID and account. macOS may still ask for permission again.

## Development and validation

```sh
node scripts/bridge.js --sync
npm run check
npm test
npm run smoke
npm run build:helpers
```

Set `SWITCHBOARD_CORE` to a matching checkout with its runtime installed to include the Deno and program integrity tests. `npm test` uses isolated Mail fixtures and injected native/HTTP transports. On macOS it also exercises native EventKit date behavior without requesting access or saving data. `npm run smoke` imports separately copied plugins and checks a real loopback adapter using fake calendar data; it never contacts Mail or creates events. `npm run build:helpers` compiles all three native helpers on macOS. The prepared CI workflow targets Linux and macOS and compiles helpers on macOS; publishing it remains pending (see the validation record).

Optional live validation, from a normal Terminal:

```sh
APPLE_MAIL_EMAIL=you@example.com npm run live
```

This reads Reminders, reads calendars, creates/reads/updates/deletes one clearly labeled temporary event without attendees, then reads the selected Mail account, one mailbox page and at most one full message. It never drafts or sends mail, marks messages or moves them. macOS can show permission prompts. `APPLE_CALENDAR_ID` can select the writable test calendar; otherwise the default writable calendar is selected. Cleanup identity and results are stored in ignored `.build/live-report.json`; if cleanup fails, delete the recorded temporary event manually.

The implementation session passed the fixture tests and helper compilation. Its sandbox prevented real loopback listening, EventKit service access and JXA access to Mail. Real Mail sending, native draft persistence and real Calendar writes therefore remain unverified. See [VALIDATION.md](VALIDATION.md) for details.

The runtime source lives in `shared/runtime.js` and is vendored into each new plugin so individual installations are self-contained. Run `npm run sync` after changing it; `npm run check` rejects stale copies.

With a Switchboard checkout and its dependencies installed, `SWITCHBOARD_ROOT=../switchboard npm run integration` exercises the actual installer with a temporary local tarball, database and copied plugins. It checks repository-wide and single-folder installation while suppressing native services; it never changes your running instance.

## Further macOS integrations

See [ROADMAP.md](ROADMAP.md). Contacts is the next recommended addition, followed by Notes, Shortcuts and Spotlight file search. Photos, document OCR/PDF extraction and Maps are also useful candidates.

## Releases

Release-please opens version and changelog pull requests from Conventional Commits. Merge the release PR to publish its tag and GitHub release. Plugin manifests are updated with their package versions. Family repositories maintain an independent version for each plugin.
