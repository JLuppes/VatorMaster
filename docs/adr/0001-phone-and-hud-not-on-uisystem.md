# The phone and HUD are drawn by hand, not with uiSystem

Status: proposed, 2026-12-24. Not yet agreed by the pack's owners.

**Context.** The pack's `AGENTS.md` (Stack, Menus) says to use the engine's `uiSystem` for UI inside the game. The phone (feed, upgrades, control and report tabs) and the HUD (clock, hint, paused banner and mouse tooltip) are drawn on the 2D canvas every frame instead. `drawPhone`, `drawHud` and `drawTooltip` share the same drawing helpers, such as `uiRound` and `uiText`. The phone's buttons check for a click as they're drawn.

**Decision.** Keep them as they are for now, as a known deviation from that rule.

**Why.** The phone needs scrolling clipped lists, wrapped text, part-filled stars and a progress bar inside buttons. `uiSystem` in littlejsengine 1.31.4 has no scrolling container, clip region or word wrap. Its `UISlider` can act as a scrollbar, but it doesn't move or clip other widgets. A port would probably keep much of the custom drawing and change how the phone looks. It would also change how clicks are shared with the tower, because `uiSystem` uses up a click on a widget before `gameUpdatePost`, where the game reads clicks for both. No port has been tried.

**Cost.** The phone's tabs and buttons have no keyboard or gamepad navigation, which `uiSystem` widgets support. Only pausing has a key, Space. The lists scroll with the mouse wheel, and by touch only through code of the game's own, see the note below.

**Reopen when** any of these happens:

- The game needs keyboard, gamepad or touch-scroll support on the phone.
- The engine gains scrolling or clipping containers.
- A new phone screen fits plain `uiSystem` widgets.
- The pack's owners decide the rule should hold here.

**Note, 2026-12-24: touch.** The game now needs touch-scroll on the phone, which is one of the conditions above. The proposal is still to keep the phone drawn by hand, because `uiSystem` 1.31.4 has no scrolling or clipping to move to. Touch is done by hand too: `src/pointer.js` tells a tap from a drag, and `phoneInput` moves the list with the finger, without any glide after it lifts. The buttons are drawn bigger while a finger is in use, from `TOUCH_SIZES` in `src/theme.js`. Keyboard and gamepad support are still missing. The pack's owners haven't agreed to this either.
