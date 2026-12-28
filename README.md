# vitela

vitela is a small browser-based image tool that turns layered images into a soft paper-like composition.

## What it does

- Load images and videos (or drag and drop directly onto the canvas)
- Play a video live while it is the top visible layer, and freeze a frame automatically when another layer is stacked on top (with scrubbing to pick any frame)
- Switch scanner bed presets (`16:9`, `9:16` Instagram Stories, `4:5` Instagram Portrait, `1:1` Square, or custom dimensions), image fit (`cover`, `contain`, `stretch`), and independent image scale
- Adjust blur, grain, organic per-layer ink bleed, warmth, and paper settings globally or per layer
- Reorder, toggle, or remove individual layers
- Save, load, export, and import presets
- Export the current composite as PNG or video (capped at 25s), or export a mixed layer-by-layer sequence (PNG for image-top steps, video up to 25s for video-top steps)

## How to use

1. Open `index.html` in a browser.
2. Load your images.
3. Adjust the settings until the look feels right.
4. Export the image when you are done.

## Files

- `index.html` - app structure
- `styles.css` - visual style
- `script.js` - canvas rendering and controls

## Notes

The project runs entirely in the browser and does not need a build step.