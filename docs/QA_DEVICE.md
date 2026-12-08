# Device QA checklist (M8)

Run this on real hardware before the soft launch. The cloud CI renders WebGL in software
(SwiftShader), so it checks behaviour, not frame rate.

## Devices

| Tier   | Android                                    | iOS                         |
| ------ | ------------------------------------------ | --------------------------- |
| Low    | 3 GB RAM, Mali-G52 class (e.g. Galaxy A13) | iPhone SE (2nd gen), iOS 16 |
| Mid    | Pixel 6a or Galaxy A54                     | iPhone 12                   |
| High   | Galaxy S23 / Pixel 8                       | iPhone 15 Pro               |
| Tablet | 10" Android tablet                         | iPad (9th gen)              |

## Frame rate and thermals (M1 pass criterion)

- [ ] **60 fps target** on mid and high tier, with no stutter longer than 50 ms. Measure in these
      situations:
  - city view at furnace 1 with no storm;
  - a storm with 20+ wolves and wraiths;
  - overdrive, Sera's Firestorm;
  - the Frost Colossus fight.

  Measure with Android GPU Inspector / Xcode Instruments, or a debug frame-time overlay.

- [ ] **Low tier holds at least 30 fps.** Check what Settings → Graphics says "Auto" picked on
      each device (low for 2 GB of memory or less, two cores or fewer, or software WebGL), then
      play both tiers on the low-tier phone. If Low still drops below 30 fps, lower more in
      `apps/game/src/render/quality.ts` (resolution, snow, ground scale) before cutting effects.
      If a mid-tier phone is detected as Low, loosen `autoTier`. The client's own work per frame
      can be compared between builds with `pnpm --filter @thawline/game perf` (CPU slowed 4×;
      the GPU's share needs the real phone).
- [ ] **Smoothness on Auto** (`apps/game/src/render/adaptive.ts`):
  - Every loop (the game, the battle, the War Camp yard) draws at most 60 frames a second, also
    on 90–144 Hz screens.
  - On Auto, when the page shows fewer than 42 fps for two 2-second windows in a row, the game
    lightens itself one step at a time:
    1. no live blur behind panels and menus (`fx-lite` on `<html>`, as on the Low tier);
    2. resolution 2 → 1.5 → 1;
    3. the Low tier's painting (fewer glows and flames, less snow).

    A chosen High or Low stays as chosen. Check that a slow phone settles smooth within about
    15 seconds and that a fast one keeps the full look. Automated browsers keep the full look
    (`?fx=auto` turns it back on); `scripts/perf.mjs` also reports the shown fps per scene,
    menus included.
- [ ] **Thermals:** after 20 minutes of play the device is not throttling below target. Record
      battery drain per 30 minutes.
- [ ] **Memory:** no growth over 30 minutes; the app is not killed when sent to the background
      and resumed.
- [ ] **Side by side with `docs/Thawline.html`** on the same device: the same feel for movement,
      chopping, carrying, thaw, the storm and the HUD.

## Input and layout

- [ ] The virtual joystick works in the lower half, and buttons never steal a drag.
- [ ] Notches, punch-holes, the iOS home indicator, Android gesture navigation: no HUD element is
      cut off (safe-area insets).
- [ ] Portrait and landscape on phones and tablets: every modal fits and scrolls; no horizontal
      scroll.
- [ ] System font scaling at 130%: text does not overlap.

## Network and server authority (M2 pass criteria)

- [ ] **Reinstall:** delete the app, reinstall, sign in with Apple/Google, and the same city comes
      back.
- [ ] **Clock tampering:** change the device clock ±1 day mid-session. Timers, storms and energy do
      not move, and nothing finishes early.
- [ ] **Airplane mode mid-session:** a toast appears, gathering keeps being collected, and on
      reconnect it is re-sent. A rejected or lost intent is rolled back.
- [ ] **Background for over 60 s, then return:** the welcome sheet shows the server's offline
      earnings.
- [ ] Slow 3G profile: actions stay responsive (optimistic), and no duplicate rewards after
      retries.

## Heroes and army (M3)

- [ ] Recruit ×1 / ×10: odds are visible before paying; the reveal animation is smooth; gems are
      charged once even with a double tap or a flaky network.
- [ ] Training and healing finish on server time while the app is closed (the push arrives, if
      enabled in M7).
- [ ] The expedition battle animation plays at full speed on the low tier.

## Store and platform

- [ ] Sign in with Apple and Google on device; account linking from the guest account.
- [ ] In-app account deletion works and signs out (store requirement).
- [ ] IAP sandbox purchases (M7): validated by the server, restored on reinstall.
- [ ] Push permission prompt only after a meaningful moment (M7).
- [ ] Audio: respects the silent switch (iOS), ducks for calls, resumes after an interruption.
- [ ] Localization (EN, ID): no truncated strings on the low-tier phone.
