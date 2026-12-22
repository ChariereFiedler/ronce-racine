# `detection-sweep` - changelog

Kept beside the skill and never distributed: it is history, and the
SKILL.md is the procedure an agent has to follow. No pointer is left in
the skill, because in a repository where it is installed this file is
not there and the pointer would dangle.

- 1.0.5 (2026-12-22) - the exit condition accepts a cause listed as capped: it
  demanded a ticket per failure while the creation cap forbids it past 5. The
  maintainer's test procedure moved to the README

- 1.0.4 (2026-08-08) - dropped the fictional example projects from the precedence note

- 1.0.3 (2026-08-08) - sweep.ts iterates instead of returning a value from forEach

- 1.0.2 (2026-07-20) - co-located test procedure for sweep.ts (scripts/sweep.test.ts)

- 1.0.1 (2026-07-20) - workflow directives clarified as skill options, not sweep.ts flags

- 1.0.0 (2026-06-19) - initial versioned release + state-of-the-art enrichment (routing, context, protocol, traps, exit condition)
