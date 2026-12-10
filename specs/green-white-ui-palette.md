# Specification: Green and White UI Palette

## Problem

The current interface color choices do not fit the user's preference. Replace
the current palette throughout the light UI with a cohesive green-and-white
palette.

## Approved direction and proposed color assignments

The user selected a whole-UI palette, approved the green/white direction and
these exact colors, chose to retain semantic error/warning colors, and limited
the change to the current light appearance:

| UI role | Color |
| --- | --- |
| Page background | `#F5FAF6` |
| Surface and form-control background | `#FFFFFF` |
| Primary text and entered form text | `#15392C` |
| Secondary text and placeholders | `#486252` |
| Primary actions, links, and green indicators | `#167A4A` |
| Primary action hover | `#12623C` |
| Soft accent surfaces and neutral badges | `#E5F3E9` |
| Borders | `#CBDCCF` |
| Focus ring | `#72B78A` |
| Text on primary green actions | `#FFFFFF` |

Keep existing red error and amber warning colors so feedback meaning remains
clear. Success and neutral UI accents should use the green palette above.

## Scope

- Apply the palette consistently across all user-facing pages and shared
  components.
- Recolor page backgrounds, surfaces, typography, form controls, borders,
  links, buttons, focus indicators, icons, and neutral status/badge styling to
  the defined palette.
- Keep existing layout, wording, behavior, and validation unchanged.
- Apply this palette to the current light appearance only.

## Out of scope

- Adding a dark theme or changing the existing dark-mode variables.
- Recoloring error or warning feedback away from its existing semantic red or
  amber colors.
- Changing content, layout, interactions, or non-UI media.

## Acceptance criteria

1. User-facing light-mode pages and shared components use the defined green and
   white palette rather than the previous gray/blue palette for neutral UI
   styling.
2. Text, controls, links, buttons, surfaces, borders, focus indicators, and
   neutral badges follow their assigned roles in the palette table.
3. Error feedback remains red and warning feedback remains amber.
4. Existing page behavior, validation, layout, and wording are unchanged.
5. No dark theme is added, and the existing dark-mode variables are unchanged.

## Verification

- Inspect representative pages and shared components in the browser, checking
  computed colors for text, controls, surfaces, buttons, links, and focus
  styles.
- Confirm error and warning feedback retain their semantic colors.
- Run the production build and TypeScript check.

## Status and verification

Approved by the user before implementation.

- `npm run build` compiled the app and generated all static pages. It reported
  the repository's existing ESLint configuration error:
  `Unexpected non-object config at user-defined index 12`.
- `npx tsc --noEmit` passed.
- Browser inspection confirmed the page background (`rgb(245, 250, 246)`),
  primary text (`rgb(21, 57, 44)`), green action color (`rgb(22, 122, 74)`),
  border (`rgb(203, 220, 207)`), and form text/placeholder colors
  (`rgb(21, 57, 44)` / `rgb(72, 98, 82)`).
- Existing red and amber semantic utility classes were not changed.
