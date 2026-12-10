# Specification: Global Interface Text Color

> Historical specification superseded by
> [green-white-ui-palette.md](green-white-ui-palette.md).

## Problem

Gray text across the interface, including labels and titles, is too difficult
to read. Increase its contrast consistently throughout the app.

## Approved requirements

- Change neutral gray text used across the app to `#0f172a`.
- Include titles, labels, descriptions, supporting copy, and metadata wherever
  they currently use neutral gray text.
- Apply consistently across pages and shared components.
- Preserve the current colors of input and textarea placeholders (`#475569`)
  and neutral gray status or badge text.
- Preserve non-gray semantic text colors, such as colored status indicators and
  links, along with backgrounds, borders, and other non-text styling.
- Do not change wording, layout, interaction, or form behavior.

## Out of scope

- Changing placeholder colors or the existing form-control text color.
- Recoloring semantic status, badge, or link colors that are not neutral gray.
- Changing non-text colors or visual styling.

## Acceptance criteria

1. Neutral gray interface text outside the stated exceptions computes to
   `rgb(15, 23, 42)` across pages and shared components.
2. Input and textarea placeholders remain `rgb(71, 85, 105)`.
3. Neutral gray status and badge text retains its existing color.
4. Non-gray semantic colors and all non-text styling remain unchanged.

## Verification

- Inspect representative page titles, labels, descriptions, metadata, and
  shared interface text in the browser, including computed colors.
- Confirm placeholder and neutral status/badge exceptions retain their colors.
- Run the production build.

## Status and verification

Approved by the user before implementation.

- The production build compiled and generated all static pages. It also emitted
  the repository's existing ESLint configuration error:
  `Unexpected non-object config at user-defined index 12`.
- Browser inspection confirmed updated interface text and navigation render in
  Tailwind's Slate 900 color. Input text remains `rgb(15, 23, 42)` and
  placeholders remain `rgb(71, 85, 105)`.
- Neutral status and badge text classes were left unchanged.
