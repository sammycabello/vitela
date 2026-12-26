# vitela

vitela is a small browser-based image tool that turns layered images into a soft paper-like composition.

## What it does

- Load one or more images (or drag and drop directly onto the canvas)
- Switch canvas presets (`16:9`, `9:16` Instagram Stories, `4:5` Instagram Portrait, `1:1` Square) and image fit (`cover`, `contain`, `stretch`)
- Adjust blur, grain, organic per-layer ink bleed, warmth, and paper settings globally or per layer
- Reorder, toggle, or remove individual layers
- Save, load, export, and import presets
- Export the final composite or layer-by-layer sequence as PNG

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