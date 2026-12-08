# ManaVignan image library

Only genuine Vignan photographs with a reuse licence or written permission go here. The full list, sources and licences are in `DOCS/MANAVIGNAN_IMAGE_CATALOG.md`.

Folders: `campus/`, `events/` (in use); create `academics/`, `library/`, `laboratories/`, `hostel/`, `sports/`, `students/`, `clubs/`, `transportation/`, `healthcare/`, `banners/`, `branding/`, `icons/` as licensed photos arrive.

## Adding a photo

1. **Name and crop.** Use a descriptive filename (e.g. `library/ntr-library-reading-hall`). Crop to 16:9 and export `<name>-480.webp`, `<name>-960.webp` and `<name>-1600.webp`.
2. **Credit it.** Add an entry to `client/src/assets/photos/credits.json` with `key` (the banner it replaces, e.g. `campus-library`), `file` (`/assets/manavignan/library/ntr-library-reading-hall`), `title`, `author`, `licence`, `licenceUrl` and `source`.
3. **Done.** The banner switches from the placeholder art to the photo, with the credit shown on the banner and on the About page.

Photographs supplied by the app's owner (with their permission) are marked `"suppliedByOwner": true` in credits.json, with `author`, `licence` and `source` left empty; they show no credit line. Never add images from vignan.ac.in or social media without written permission. Never add photos of other universities, AI-generated "campus" images, or official Vignan logos.
