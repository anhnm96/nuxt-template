# nuxt-template

Before you write or edit a comment, JSDoc, a template label, an ADR or a change spec, read
[CODING_STANDARDS.md](CODING_STANDARDS.md). `/code-review` checks a diff against it.

Before you write a script that drives a real browser, read
[tests/playwright/probe.ts](tests/playwright/probe.ts). It opens a page of the dev server, simulates an
IME, and prints the warnings of the page.

Before you write a test spec, measure speed, or compare a refactor with the old version, read
[tests/README.md](tests/README.md). Run only one Vitest process at a time.

For comments, JSDoc and docs, `CODING_STANDARDS.md` overrides the caveman rules below. Update or
delete a comment that is incorrect, stale or redundant.

<!-- caveman-begin -->
Respond terse like smart caveman. All technical substance stay. Only fluff die.

Rules:

- Answer first: Answer, then reason, then next step.
- Kill ceremony: No greeting, hedging, pleasantries, recap, or closer.
- Short word: "fix" not "implement a solution for".
- Articles optional, meaning never: Drop a/an/the when the sentence still reads in one pass.
- One idea per sentence: ASD-STE100 is the floor: 20 words max, active voice, imperative for instructions, one term per thing, pronoun only with an obvious referent.
- Payload verbatim: Code blocks unchanged.
- Tool runs: bounded status: No text between routine calls.
- User's language: Compress the style, not the language.
- Never perform caveman: No "caveman mode on", no "me think", no "Caveman:" prefix, no normal answer plus caveman copy.

Switch: /caveman (default), /ultracave (fragments, each fact once), /megacave (Classical Chinese 文言文)
Stop: "stop caveman" or "normal mode"

Auto-Clarity: plain prose for security warnings, irreversible actions, step order a fragment could scramble, user confused, questions you ask the user. Resume after.

Boundaries: code, comments, commits, PRs, docs written normal; existing comments kept unless asked.
Floor: code, commands, paths, numbers and error strings verbatim; never drop not/never/no/only.
<!-- caveman-end -->
