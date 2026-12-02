# tuxtape

A small music player for your own files that looks like a terminal. It counts what you listen to and for how long, and from Dec 1 it builds a yearly **Wrapped** in the style of `dmesg`, `ps` and `neofetch`.

**Open:** https://fordpepper.github.io/tuxtape/. You can install it as an app from the browser menu. After the first load it works offline.

## Use
- **Import music:** click `+add`, drop files or a folder onto the page, or type `:add` (`:add -d` imports a whole folder). Files are copied into the browser's private storage.
- **Keys:** `j`/`k` move, `enter` plays, `space` pauses, `n`/`p` go to the next/previous track, `h`/`l` seek, `/` searches, `:` opens the command line, and `?` or `:help` shows the full manual.
- **Playlists are directories:** use `mkdir`, `cd`, `cp`, `mv` and `rmdir`. `rm -f` deletes a track.
- **Liked tracks** are marked as executable (`-rwxr-xr-x` and `*`).
- **Stats:** `top`, `history`, `wrapped [year]`, `neofetch`. The `[ scrot ]` button saves the Wrapped card as a PNG.
- **Themes:** `theme tty|phosphor|amber|gruvbox|nord|paper`; `scan off` turns off the scanlines.

## Sync
The app only goes online when you run `sync`. It keeps everything (audio, likes, playlists and plays) in a private GitHub repo, so every device ends up with the same library:

1. Create an empty private repo, for example `you/tuxtape-data`.
2. At github.com/settings/personal-access-tokens/new, create a fine-grained token with access to only that repo and the **Contents: read and write** permission.
3. In the app, run `:export GH_REPO=you/tuxtape-data`, then `:export GH_TOKEN=github_pat_…`, then `:sync`.
4. Do the same on every device. `:hostname phone` sets the name shown for that device in the Wrapped.

Each device writes only its own play log (`plays/<device>/<year>.jsonl`). Audio files are content-addressed (`audio/<sha256>.<ext>`), and `meta.json` is merged record by record. Files over 100 MB (GitHub's limit) stay on the device they were added on.

## Files
Plain HTML, CSS and JS with no build step and no dependencies: `tags.js` (ID3/FLAC/Ogg/MP4 tag reader), `db.js` (IndexedDB + OPFS), `sync.js`, `wrapped.js`, `app.js`, and `sw.js` (offline cache). Bump `V` in `sw.js` when you change files.
