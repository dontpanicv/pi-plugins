## [0.2.0]

### Added

- Questions with options to press, in the conversation and the Inbox (`ask_person`).
- Read-only threads: they look and report, and can change nothing.
- The sidebar draws a Space's threads as branches under it, each in the colour of what it needs.
- `list_files`, `search_files` and `git_read` for a Space and its read-only threads.

### Changed

- A report wakes the Space's model only where the Space has a next step after it; any other just shows.
- A Space can no longer change files or run commands itself.

### Fixed

- The Overview button stands on one line with the other parts below the message field.
- An answer sent with the form keeps its picks on the card, however fast the agent goes on.

## [0.1.0]

### Added

- First version.
