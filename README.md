# vitela

vitela is a browser-based tool that stacks images and videos into a translucent vellum paper composition, rendered in real time with WebGL2.

## Features

- **Mixed image & video stacks**: load images and videos together with natural numeric filename ordering (`1...9, 10...19`). When a video is the top visible layer, it plays live; as soon as another layer sits above it, it freezes on a frame for the stack.
- **Dedicated layers panel**: collapsible left panel with thumbnails, drag-and-drop reordering with insertion line and auto-scroll, `Alt + ↑/↓` (and `Alt + Shift + ↑/↓`) keyboard moves, plus quick `sort` and `rev` actions.
- **Independent bed & image sizing**: switch scanner bed presets (`16:9`, `9:16` Instagram Stories, `4:5` Instagram Portrait, `1:1` Square, or custom pixel dimensions), choose image fit (`cover`, `contain`, `stretch`), and adjust `image scale` globally or per layer.
- **Vellum & ink engine (WebGL2)**: real-time GPU shaders for paper translucency, organic per-layer `ink bleed`, sheet-masked `layer blur`, warm veil, paper warmth accumulation, stack offsets/rotation, and film grain.
- **Per-layer overrides & presets**: edit settings globally or click any layer to override its individual look; save, load, export, and import JSON presets.
- **Mixed export**: export a single `png` or `video` (up to 25s), or run `sequence` to export the stack step by step (PNG for image-top steps, video up to 25s for video-top steps).

## How to use

1. **Open the app**: open `index.html` in any modern browser with WebGL2 support.
2. **Load media**: click `load` or drag and drop images and videos directly onto the canvas.
3. **Arrange the stack** (left panel):
   - Drag rows to reorder, or select a layer and use `Alt + ↑/↓` (`Alt + Shift + ↑/↓` to jump to top/bottom).
   - Use `sort` to restore natural filename order, `rev` to reverse the stack, `vis`/`off` to toggle visibility, and `‹` to collapse the panel for a larger canvas view.
4. **Work with videos** (bottom bar):
   - While a video is the top visible layer, press `play`/`pause` (or `Space`) and scrub the timeline.
   - To change the frozen frame of a video underneath another layer, select that layer in the left panel and drag the scrubber.
5. **Adjust canvas & look** (right panel):
   - Set the scanner bed format/size and image fit under `canvas`.
   - Tweak `settings` globally, or click a layer in the left panel to override per-layer controls (press `Escape` or click the layer name in `settings` to return to `global`).
   - Save reusable setups under `presets`.
6. **Export**:
   - Click `png` for a still frame or `video` when the top visible layer is a video (clipped at 25s max).
   - Click `sequence` in the bottom bar to export each layer step of the stack as an individual PNG or video.

## Files

- `index.html` - app structure
- `styles.css` - visual style
- `webgl-renderer.js` - WebGL2 shader pipeline
- `script.js` - layer management, video playback/export, presets, and UI controls

## Notes

Runs entirely in the browser with WebGL2 and requires no build step.
