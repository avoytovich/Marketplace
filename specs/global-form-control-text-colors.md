# Specification: Global Form-Control Text Colors

> Historical specification superseded by
> [green-white-ui-palette.md](green-white-ui-palette.md).

## Problem

Form text is too light to read comfortably. Improve the contrast of entered and
placeholder text consistently across the platform.

## Approved requirements

- Apply the color rule to every `input`, `textarea`, and `select` control across
  the app.
- Use `#0f172a` (Slate 900) for entered or selected text.
- Use `#475569` (Slate 600) for placeholder text.
- Leave labels, buttons, borders, backgrounds, focus styling, validation, and
  control behavior unchanged.

## Acceptance criteria

1. Computed text color for input, textarea, and select controls is `rgb(15, 23,
   42)`.
2. Computed placeholder color for input and textarea controls is `rgb(71, 85,
   105)`.
3. Existing form behavior and non-text styling remain unchanged.

## Verification

- Check representative controls in the browser, including their computed text
  and placeholder colors.
- Run the production build.

## Record status

This specification records the user's approved color and scope choices. It was
written after the CSS change had already been applied; it does not change the
fact that the required pre-implementation spec approval step was missed on that
change. For future work, create and approve the spec before editing application
code, as required by `AGENTS.md`.
