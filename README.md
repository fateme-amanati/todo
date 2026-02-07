# MiniPlan — Full Offline

✅ Works offline and stable on Safari/Chrome (no Service Worker, no IndexedDB, no CDN).  
✅ Data saved in localStorage.

## Run
Option A (simplest): open `index.html` by double click.

Option B (server, optional):
```bash
python3 -m http.server 9000
```
Open: http://localhost:9000

## Controls
- Planner lanes:
  - Drag on empty lane to create a block (Plan or Log)
  - Drag a block to move
  - Drag the bottom handle to resize
  - Double click a block to edit title
  - Right click a block to delete
- To‑Do / Reminders / Routines: tick / undo / delete
- Trackers: Water fills cup, Energy ring fills, Food bowl empties, Sleep battery fills
- Export/Import: sidebar buttons

If you see a red error box, screenshot it and send it.


## Troubleshooting
If you previously opened an older version, hard refresh or clear site data.


## New in v6
- Focus timer (Pomodoro) + XP/Level
- Mood check‑in
- Badges
- Auto‑plan tomorrow
- Fortune (52 playing cards)

Note: Fortune is for fun only.


## v6.3
- Fixed broken HTML injection (Fortune/Settings)
- Fixed JS scope crash (state not defined)
