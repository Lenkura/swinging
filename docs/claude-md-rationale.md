# Why the CLAUDE.md rules say what they say

`CLAUDE.md` is loaded into every request, so it keeps each rule to a line or two. The reasons
behind the rules, and the incidents that produced them, live here instead. Read the section
a rule points at when the short form leaves you unsure how to apply it.

---

## Session briefing

Three points where the obvious reading is the wrong one:

- **List in id order, not priority order.** An action plan is usually a deliberately
  sequenced build order, and sorting by priority scrambles it — a `medium` step that
  must happen fifth does not belong at the bottom. Annotate priority on the item
  (e.g. `— pending (medium)`) rather than reordering by it.
- **"Outstanding" means `in_progress` before `pending`.** Work already started is the
  next thing to do; suggesting a fresh `pending` item while another sits `in_progress`
  invites two open fronts. Only fall through to the first `pending` item when nothing
  is `in_progress`.
- **Surface a blocking open question, and only a blocking one.** If an entry in
  `open_questions` prevents the suggested step from being attempted, show it — being
  told to install a missing runtime beats discovering it three commands later. Do not
  dump the whole list; a non-blocking question is noise in a briefing.

---

## Work-item close-out

Because there is no automatic session summariser, this close-out is the only thing that makes a
session resumable. If a usage limit or interruption ends the session here, the next briefing
reads real state instead of re-deriving it.

**`current_activity` is a trail, and the briefing prints only its newest two entries.** Entries
are separated by ` || `, newest first, each opening with its date. The field is a pointer to
now - the next step, what is unverified or blocked - not a narrative: one project's reached
eleven entries and 6.6 KB, printed whole at every session start, and another's 24 KB. Keep two
or three entries in the field and move the older ones, verbatim and newest first, to
`history/current-activity-trail-<from>-to-<to>.md`, where they stay greppable. The briefing
counts what it leaves out, so a field that has grown past the cap says so every session rather
than costing silently.

---

## Session hygiene

Every request re-sends the whole conversation, mostly from the prompt cache, so what stays in
context is paid for on every later turn:

- **`/clear` between unrelated tasks.** History from the last task is cost with no benefit to
  the next one. After two failed corrections on the same problem, `/clear` and restate the
  problem with what you have learned — a long corrected thread keeps steering back towards the
  wrong attempts.
- **Pick model and effort at session start.** Switching mid-session invalidates the prompt
  cache, so the next request re-sends everything at full price.
- **`/compact <focus>` only at natural breaks,** while the cache is still warm, and say what to
  keep. To abandon a dead end, `/rewind` to before it rather than compacting it into the
  summary.
- **The exception:** a deep single-problem session (a long debugging hunt) should keep its
  history; the earlier dead ends are what stop it repeating them.

---

## Template model

The template is a **snapshot**: a project scaffolded from it owns its `CLAUDE.md` from that
moment and may change or drop anything in it. Five sections are the exception, because the
framework does not work without them, and a freshness check reports a project that lacks one:
Session Briefing, Work-Item Close-Out, Session Hygiene, Branch Naming, Design Gate. The
sections only some projects need - Testing, Agent Voice - live in the template's `sections/`
folder and are appended by `/new-project` when their trigger appears (a named test runner; a
request for voice modes). An untriggered section is **absent, never a stub**: `/finish-branch`
reports a missing Testing section loudly, whereas a placeholder that happened to run would
report tests passing on a project that has none. The working rules and environment notes that
every project used to copy live once in the workspace-root `CLAUDE.md`, which loads in every
project beneath it; the sections below are their full wording.

---

## Working rules

- **Verify before trusting.** A memory, a learning, a CLAUDE.md line or a note that names a
  file, a command, a flag or a number was true when it was written. Check it against the repo
  before acting on it; when it disagrees with what is there, say so, then verify - do not
  silently pick one. Never store what the code or git already holds (a layout, a dependency
  list, a merge), because a stored copy is the one that goes stale.
- **Verify before building.** Before implementing a pending action-plan item, check whether it
  already exists in the codebase — listed items are sometimes already done. Don't duplicate work
  or assume a task is unstarted without looking.
- **Done means verified.** Do not mark a task complete on code-completeness alone when its
  `done_when` requires runtime behaviour (a window opening, an endpoint responding). Keep it
  `in_progress` and record the exact run/verify steps until the behaviour is actually observed.
- **Audit batch edits before testing.** After any change touching 5+ files — pattern rollouts,
  family-wide migrations — re-read every file you changed and diff each against the reference
  implementation before running tests. Report deviations explicitly; watch for split or
  duplicated lifecycle methods and invented function names. Prefer verifying a 2–3 file pilot
  before fanning out to the rest.
- **Check the toolchain before writing code.** For any new language, repo, or runtime, confirm
  the pinned SDK/runtime version, what is actually installed, and that the test command runs
  end-to-end on existing code. Report a gap and let the user choose to proceed, install, or
  defer — do not discover it after the work is written.
- **A background run is not evidence.** Never report a test or build as passing from a
  backgrounded process's exit code. Re-run in the foreground and quote the actual summary line;
  treat non-empty stderr or in-band error text as failure even on exit 0.

---

## Environment and tooling

This workspace runs on Windows with both PowerShell and Git Bash available. Match the tool to
the shell — the recurring gotchas:

- **Shell match.** PowerShell syntax (`$env:VAR`, `Test-Path`) fails in a Bash call and the
  reverse; the `!` prompt is Git Bash. Use PowerShell for Windows filesystem work and Bash for
  POSIX-native ops; prefer the `Glob`/`Read` tools over shelling out for file checks.
- **Never write file content through a shell heredoc.** Use the `Write`/`Edit` tools. Quoting the
  delimiter is *not* sufficient protection: a quoted `<<'PY'` has still had `\\` collapsed to `\`
  before bash saw it, and a non-raw Python string then wrote that out as a literal `0x08` byte
  inside a markdown file — silently. Another heredoc died with a bash parse error mid-write. The
  collapse happens above bash, so no amount of shell quoting fixes it. If a heredoc is genuinely
  unavoidable, keep backslashes out of the body (build them with `chr(92)`) and verify with
  `cat -A` before trusting the result.
- **Here-strings / quoting.** Use `@'...'@` in PowerShell and `"$(cat <<'EOF'…EOF)"` in Bash —
  never bash-escape quotes inside a PowerShell here-string. Always quote a Bash heredoc
  delimiter (`<<'EOF'`) — an unquoted one turns `\b`-style escapes into literal control bytes.
  For commit messages skip here-strings entirely: use a single-line `git commit -m`, or write the
  message to a file and `git commit -F <file>`. Read the subject back to confirm.
- **Git Bash path mangling.** Git Bash rewrites `/`-leading arguments into Windows paths
  (`robocopy … /E` → `E:/`, `/sdcard/…` mangled). Prefix with `MSYS_NO_PATHCONV=1`, or run the
  native tool from PowerShell.
- **Sandbox.** Tools cannot read or write under `C:\Users\**`. Keep scripts and outputs on a
  non-user drive, tee background-task output to a project-local file, and have the user run any
  user-profile command themselves via the `!` prefix.
- **Interactive CLIs.** Tools that default to a REPL (e.g. `ollama run`) hang when invoked
  non-interactively — drive them via their API or pipe input on stdin.
