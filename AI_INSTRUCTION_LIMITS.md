# 50,000-character AI instructions

## Previous and new limits

| Field or transport | Previous behavior | New behavior |
| --- | --- | --- |
| Brand > Default instruction for AI-generated designs | Editor maxlength 2,000; server Brand context rejected values over 2,000; save/server normalization trimmed edge whitespace | 50,000 characters, with exact text preserved and explicit overflow validation |
| Post-specific Design Prompt | Editor and design-plan API limited to 1,200; saved-prompt library trimmed and sliced to 1,200; form reload sliced to maxlength | 50,000 characters in editing, saves, retrieval and requests; no truncation on reload |
| Calendar Design Prompt | maxlength 1,200; import/manual normalization trimmed edge whitespace | Same 50,000-character contract, including manual edits, CSV imports, persistence and generation handoff |
| Carousel instruction carrier | Direction editor 600, content normalization 600 and Studio normalization 900 | Original direction/post Design Prompt preserved up to 50,000; generated visual context remains a separate field |
| AI design JSON bodies | Global 32 KB ceiling | 1 MB only for design-plan, carousel-content and AI Designer planning routes; the existing 32 KB default remains for other routes |
| Brand metadata in the publishing assistant | Copied Brand instruction clipped to 1,200 | The same 50,000-character Brand contract, without changing caption or accessibility behavior |

The application uses JavaScript/textarea UTF-16 length consistently for counters and validation. Native textarea newline normalization is respected: Windows clipboard CRLF is counted as the LF text that the browser actually inserts. Over-limit paste is rejected with an explicit message instead of partially inserting text.

## Implementation

`src/instruction-limits.js` owns the shared limit, exact-text validation, separate Brand/post instruction blocks and reusable multiline editor/counter behavior. Textareas have at least eight rows, vertical resize handles and mobile-friendly sizing. Saved/loaded values assigned programmatically also update their counters. Existing oversized stored text is displayed and marked invalid rather than silently sliced.

Brand settings, the current Design Prompt, named Design Prompts and Calendar records continue to use their existing localStorage keys and JSON formats. There is no server database schema to enlarge. Normal browser storage capacity accommodates both fields, and storage failures leave editor text intact with an actionable save warning. No migrations rewrite existing prompt records. Brand remains permanent configuration; the post Design Prompt remains separate post metadata.

Original instructions are included in Design Director input and forwarded verbatim as separate source blocks to native-background and full-artwork image requests, refinement and corrective regeneration. The structured plan's existing generated-output limits (1,000-character visual concept and 6,000-character image prompt) remain unchanged; those derived fields no longer substitute for the original source instructions. The mock planner can produce a valid short generated plan while originals remain intact in the request/plan metadata.

Calendar and Carousel handoffs retain the post prompt and active Brand context. Carousel projects retain those fields for slide retries. The separate AI Designer planning workflow also carries original source instructions separately from generated copy. Its existing saved-content template format does not receive a duplicated snapshot of global Brand configuration. Regeneration and refinement refresh their plan when either source instruction changes, so a prior cached plan cannot silently ignore edited instructions.

Artwork composition, bright-canvas, logo and safe-area policies remain unchanged. The default Brand instruction string is unchanged. Existing Audio Library, Reel, Calendar and Carousel working-tree changes were preserved.

## Actual model/API limits

Both fields can **store and recover all 50,000 characters**. This does not mean that every image model can accept that much input.

- The configured GPT Image generation/edit API accepts at most **32,000 characters in the entire assembled image prompt**, including both instruction sources, generated visual context, copy and application policies. Requests over this bound stop with an actionable warning before an image API call. The app never reduces, summarizes or replaces the saved source text to make a request fit. Correction and reformat requests are checked too. See the official [image generation reference](https://developers.openai.com/api/reference/python/resources/images/methods/generate) and [image editing reference](https://developers.openai.com/api/reference/resources/images/methods/edit).
- The configured Design Director model remains `gpt-5.6-luna`, documented with a **1,050,000-token context window**. Planning uses a conservative UTF-8 byte upper bound, including schema, framing and reserved output, rather than an inaccurate characters-to-tokens guess. It may warn conservatively near the context boundary. Alternative model names require `OPENAI_DESIGN_CONTEXT_TOKENS` to declare their documented context window; unknown capacity is reported explicitly. No model, API key, environment file or deployment configuration was changed. See the official [model documentation](https://developers.openai.com/api/docs/models/gpt-5.6-luna).
- Upstream context/prompt-size errors are translated into clear actionable messages. Both source fields remain unchanged after errors. In Carousel, per-slide model warnings remain visible instead of being replaced by a generic retry message.

## Files affected by this task

- New shared modules: `src/instruction-limits.js`, `src/ai-prompt-capacity.mjs`.
- Brand storage/context: `src/brand-kit.js`, `src/ai-brand.mjs`, `public/brand-kit-ui.js`.
- Main editor/storage: `src/ai-style.js`, `src/saved-prompts.js`, `src/saved-design-prompts.js`, `public/app.js`, `public/index.html`, `public/styles.css`.
- API and prompt construction: `server.js`, `src/ai-config.cjs`, `src/ai-design-director.mjs`, `src/openai-image.mjs`, `src/content-assistant.mjs`.
- Calendar and Carousel carriers: `src/calendar.js`, `public/calendar.js`, `public/calendar-table.js`, `src/carousel-studio.mjs`, `src/carousel-content.mjs`, `public/carousel.js`.
- Separate AI Designer handoff: `src/ai-designer-planner.mjs`, `public/ai-designer.js`.
- Tests: `tests/long-ai-instructions.test.mjs` (new), `tests/long-ai-instructions-browser.test.mjs` (new), `tests/design-reformat.test.mjs` (its synthetic model now declares a context window).

## Validation

Full suite: **311 passed, 0 failed, 0 skipped** with Playwright/Edge browser coverage enabled.

Automated checks include:

- Exact 50,000-character strings containing Unicode, indentation, blank lines and leading/trailing spaces.
- Brand save/reload, quota failures, named prompt save/retrieve/rename/duplicate, Calendar creation/edit/CSV/save/reload, and oversized input rejection.
- Full original instruction payloads in Design Director, image generation/refinement, AI Designer and Carousel normalization/project/retry paths.
- Image API capacity warnings without a shortened API request, bounded request bodies, escaped JSON at maximum field capacity, and planning-context validation.
- Real browser paste and typing, overflow-paste feedback, counters, named-prompt selection, section navigation, refresh, Calendar prompt reopening, mobile editor sizing, displayed model warnings, and regeneration after editing instructions.
- Recovery of an invalid 50,001-character stored value without silent slicing.
- Existing Audio Library browser upload/reload/delete/MP4 audio checks and the full existing design, Calendar, Carousel, Reel and publishing suites.

Tests use mock generation and injected API clients; no paid AI image requests are needed. Browser persistence tests use isolated disposable profiles and do not modify the user's current saved Brand text or prompts.

Reproduce the full browser-inclusive run in this environment:

```powershell
$env:UPPLAI_PLAYWRIGHT_MODULE='C:/Users/DELL/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
node --test tests/*.test.mjs
```

Portable `npm test` runs all tests; browser tests explicitly skip when Playwright is unavailable. `UPPLAI_BROWSER_CHANNEL` can select another installed browser channel.

No commits, pushes or deployments were made.
