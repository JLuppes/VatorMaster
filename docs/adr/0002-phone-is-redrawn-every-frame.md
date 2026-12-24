# The phone is redrawn every frame, not cached

Status: proposed, 2026-12-24. Not yet agreed by the pack's owners.

**Context.** `drawPhone` redraws the whole phone on the 2D canvas every frame, even when nothing on it has changed. A review suggested drawing it to a second canvas and copying that until something changes.

**Decision.** Keep redrawing it every frame.

**Why.** The gain is small. On the development PC at 1280 by 720, with the engine's release build, a redraw takes about 0.2 ms of script on an empty feed, 0.3 ms on upgrades and 0.36 ms on control. An earlier measurement with the engine's debug build gave 0.55 to 0.88 ms. A frame at 60 frames a second has 16.7 ms.

The risk is a phone that shows old information. Its picture depends on the mouse, the scroll, the money, the rating, the feed, every upgrade and every cab setting. A new feature that isn't added to that list would leave the old picture on screen. Drawing also handles the clicks and settles the scroll over two frames, so a skipped draw can miss either one.

**Cost.** The script time above is spent on every frame, including those where nothing changed. The graphics card's time and the school laptop weren't measured.

**Reopen when** a measurement on a slow computer shows that the phone is what makes the game miss frames. Don't try to list everything the picture depends on. Limit how often it redraws instead:

1. Redraw every frame while the mouse is over the phone, a click or wheel turn is waiting, or `phone.flash` is above 0. Do the same when the canvas size, `gameState`, the tab or `gameSpeed` has changed.
2. Redraw on the frame after any draw that changed the scroll or the content height.
3. Otherwise redraw 15 times a second.
4. Copy the saved picture at the same point in `gameRenderPost`, at a whole-pixel offset. Headless tests have no `OffscreenCanvas`, so check for it first.
