# armstrongpeterson.com

A single page of photos in a white masonry grid. Tap a photo to view it full screen.

## Adding a photo

1. Drop the exported JPEG into `photos/stream/`.
2. Commit and push.

That's it. GitHub rebuilds the page (resizing the photo and updating `index.html`)
and Cloudflare deploys it a minute or two later. Pull before your next change so you
have the rebuilt files.

- **Order:** newest first, by the date the camera recorded. Photos without a camera
  date use the date they were first added to the repo.
- **Pin a photo to the top:** move it into `photos/pinned/`. Pinned photos show first,
  in filename order, so name them `01-…`, `02-…`, and so on.
- **Remove a photo:** delete it from `photos/` and push.
- Very large exports (over 3200 px on the long side, or over 12 MB) are automatically
  replaced with a 3200 px high-quality JPEG.
- Use JPEG, PNG, WebP or TIFF. HEIC files from an iPhone need exporting as JPEG first.

## What's in here

| Path | What it is |
|---|---|
| `photos/` | Your originals. The only folder you need to touch. |
| `index.html`, `img/` | Generated. Don't edit by hand. |
| `style.css`, `viewer.js` | The look and the full-screen viewer. |
| `build/` | The script that makes `img/` and `index.html`. |
| `.github/workflows/build.yml` | Runs the build on GitHub when photos change. |

## Building on your own computer (optional)

```
npm ci --prefix build
npm run build --prefix build
```
