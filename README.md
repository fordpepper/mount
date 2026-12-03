# mount

A music player for your own files. Each folder you mount becomes one album with its cover. The cover wall starts in the bottom-right corner, next to your thumb, and grows upward. mount counts what you listen to, and from Dec 1 it shows your year as **uptime**.

**Open:** https://fordpepper.github.io/mount/. You can install it from the browser menu. After the first load it works offline and loads instantly.

## Use
- **Mount a folder:** use the button or drop folders onto the window. Every folder that holds audio becomes an album.
  - The album cover is `cover`/`folder`/`front.jpg` from the folder, otherwise the art embedded in the files, otherwise a generated cover.
  - Files dropped without a folder go into an album named after their album tag, or "Singles".
- **Wall order:** pinned albums come first, then the ones you played last. Long-press or right-click a cover to pin or remove it.
- **Songs:** tap a song to play its album from there. The heart adds it to Liked songs. There is no shuffle.
- **Player:** tap the player bar to open the full player. Swipe down, press Esc or use the back button to close it.
- **Keys:** space plays and pauses, ←/→ seek, `/` searches, Esc goes back.

## Sync
Nothing goes online except **Sync now**. Your albums, covers, likes, pins and listening history are kept in a private GitHub repository:

1. Create an empty private repository.
2. Create a fine-grained token with access to only that repository and the permission **Contents: read and write**.
3. Enter both under Settings → GitHub repository, then tap **Sync now**.
4. Under Settings → Keyring, tap **Export keyring**. You get one `mount.keyring` file, locked with your password (AES-GCM, PBKDF2 600k).
5. On your other devices, tap **Import keyring**, enter the password, and they sync.

Each device writes only its own play log, so listening history never conflicts. Files over 100 MB (GitHub's limit) stay on the device they were added on.

## Files
Plain HTML, CSS and JS with no build step: `tags.js` (ID3/FLAC/Ogg/MP4 tags), `db.js` (IndexedDB + OPFS), `sync.js`, `keyring.js`, `stats.js`, `uptime.js`, `app.js`, and `sw.js` (offline cache; bump `V` when files change). The font is Red Hat Display (OFL, see `fonts/OFL.txt`).
