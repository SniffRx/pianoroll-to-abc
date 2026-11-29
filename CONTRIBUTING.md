# Contributing

Small changes and reproducible examples are welcome.

## Report a bug

Include your browser and operating system, steps to reproduce, and what you expected. For conversion problems, paste the shortest ABC snippet that demonstrates the problem, or attach a small MIDI file you have permission to share. Describe the expected pitches and timing. Do not upload private or copyrighted music without permission.

## Make a change

1. Use Node.js 24+, run `npm ci`, and start the editor with `npm run dev`.
2. Keep conversion logic in `src/music.ts` and add a regression test for changed music behavior.
3. Run `npm run check` and `npm run test:e2e`. Install Chromium once with `npx playwright install chromium`.
4. For interface changes, check both desktop and a narrow viewport, plus keyboard interaction. Include a screenshot when useful.
5. Explain the user-visible change and how you verified it in your pull request.

Use `npm run format` to apply formatting. Avoid unrelated refactors and new dependencies when the browser platform or existing packages already cover the need. Preserve invalid ABC drafts and the last valid melody when handling errors.

Never include credentials, local storage dumps, or private music in a change. To report a vulnerability privately, use the repository's Security tab and **Report a vulnerability** when available.
