# Creative Upgrade V3

| ID | Status | Evidence | Blocker |
|---|---|---|---|
| M1 Design reliability | DONE | Calendar assets now retain editable DOM plus a reload-safe PNG fallback; generation failure keeps the preceding `resultRef`; focused checks: 11/11 passed. | Browser acceptance remains outstanding; existing legacy assets without a saved fallback can only use their already-stored DOM. |
| M2 Calendar Prompt Studio | DONE | Local prompt compiler, stable per-row storage, compact dialog and AI Designer transfer implemented. Playwright covered pending, generated, and legacy rows with no prompt-operation API calls. | None. |
| M3 Simplified AI Designer | WIP | Prompt-first controls and duplicate protection implemented; final mock payload test passes for all four branding modes. | Browser layout, Calendar handoff, reference image and logo-overlay acceptance remain pending. |
| M4 Independent Brand Control | WIP | Final mocked payloads and refinement tested for Prompt Only, Brand Guided, Strict Palette and Brand Kit; Prompt Only excludes private brand instructions and skips automatic review regeneration. | Exact submitted image prompt is returned by the engine but is not yet rendered in the UI; browser/profile acceptance remains pending. |
| M5 Design iterations | TODO | — | Depends on M1 media recovery contract. |
| M6 Production acceptance | TODO | — | Requires all milestone evidence. |

## Decisions

- Preserve existing localStorage and IndexedDB schemas; additions must be backward-compatible.
- Use mock AI responses for all development and acceptance coverage.
- Calendar asset records retain existing fields and add optional `fallbackBlob`, `width`, and `height`; current-session editing still uses editable DOM, while reload recovery uses the durable image.
