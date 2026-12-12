# Sadman Studio

**A free, in-browser shot planner for filmmakers.** Block your scene on an overhead floor plan, look through every camera in 3D, animate the blocking, and turn it into a shot list and printable storyboard.

**Live:** https://sadmandoes.github.io/sadman-studio/

## What it does

- **Overhead plan.** Draw walls, drop in cast, cameras, lights, grip, furniture, props and cars. Drag to move, drag the gold dot to rotate. Doors and windows snap onto walls.
- **3D viewfinder.** See exactly what each camera sees, based on its lens (12–200 mm), sensor (Full Frame, Super 35, APS-C, Micro 4/3, Super 16), aspect ratio, height and tilt. You can also orbit the whole set in 3D.
- **Real lighting.** Fresnels, LED panels, softboxes, practicals and china balls with intensity, colour temperature, beam angle and shadows. Time of day: day, golden hour, night or a black studio.
- **Timeline.** Set keyframes to animate actors walking, cars arriving, dolly moves and zooms, then play the scene back.
- **Shot list and storyboard.** Grab frames from the viewfinder, add notes, reorder them, and print the storyboard or save it as a PDF.
- **Checks.** Flags crew gear that's in frame, cameras with no cast in shot, and cameras that cross the 180° line.
- **Works on phones and tablets.** Bottom tabs switch between Plan, Camera, Add and Edit; held sideways, the tabs move to a side rail. Pinch to zoom, use two fingers to pan, and tap an item for rotate, key, duplicate and delete buttons. The viewfinder has a fullscreen mode and quick lens buttons.
- **Install it like an app.** Use "Add to Home Screen" on a phone or "Install" in Chrome or Edge on a computer. Once it has been opened, it also works offline, which helps when you're on location with no signal.
- **Your data stays local.** Scenes autosave in your browser. Save and open `.sadman.json` files to keep or share them. You can also export the plan as a PNG and viewfinder stills at 1920 px.

## Shortcuts

| Key | Action |
| --- | --- |
| V / W / M / L | Select, walls, measure, label |
| Q / E | Rotate 15° |
| Arrows | Nudge (Shift = 1 ft) |
| Alt + drag | Duplicate while moving |
| Ctrl + D / Del | Duplicate / delete |
| Ctrl + Z / Ctrl + Y | Undo / redo |
| Space | Play / pause |
| K | Set a key on the selected item |
| F | Fit plan to view |

## Run locally

It's a static site with no build step. Serve the folder over HTTP, because ES modules don't load from `file://`:

```
python -m http.server 5178
```

Then open http://localhost:5178.

Built with plain JavaScript, Canvas 2D and [three.js](https://threejs.org/).
