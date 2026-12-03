# mount

A music player for your own files. Each folder you mount becomes one album with its cover. The cover wall starts in the bottom-right corner, next to your thumb, and grows upward. mount counts what you listen to, and from Dec 1 it shows your year as **uptime**.

**Open:** https://fordpepper.github.io/mount/. You can install it from the browser menu. After the first load it works offline and loads instantly.

## Use
- **Mount a folder:** use the button or drop folders onto the window. Every folder that holds audio becomes an album.
  - The album cover is `cover`/`folder`/`front.jpg` from the folder, otherwise the art embedded in the files, otherwise a generated cover.
  - Files dropped without a folder go into an album named after their album tag, or "Singles".
- **Wall order:** pinned albums come first, then the ones you played last. Long-press or right-click a cover to pin or remove it.
- **Songs:** tap a song to play its album from there. The heart adds it to Liked songs. The player bar shuffles everything when nothing is playing, and the full player has a shuffle switch.
- **Covers:** the wall shows album covers; the player shows each song's own embedded cover when it has one.
- **Player:** tap the player bar to open the full player. There are no back buttons: tap the big cover or empty space, swipe down (player) or right (album), or press Esc / your device's back.
- **Gestures (touch):** swipe a page right to go back, a song left to like it; swipe the player bar sideways for next/previous and up to open the player; drag the player or Settings down to close; swipe the player cover sideways to skip; swipe uptime cards sideways.
- **Volume:** every song is levelled to about -16 LUFS (measured once per device, in the background), so loud masters no longer blast; the player has a volume slider on computers.
- **Colours:** the whole theme, the browser bar and the tab icon take their colours from the song that is playing.
- **Keys:** space plays and pauses, ←/→ seek, `/` searches, Esc goes back.

## Sync
Nothing goes online except syncing: the sync button in the bar, or automatic sync (on by default: at launch, shortly after changes, every 10 minutes). Your albums, covers, likes, pins and listening history are kept in a private GitHub repository:

1. Create an empty private repository.
2. Create a fine-grained token with access to only that repository and the permission **Contents: read and write**.
3. Enter both under Settings → GitHub repository, then tap **Save**; the first sync starts right away.
4. Under Settings → Keyring, tap **Export keyring**. You get one `mount.keyring` file, locked with your password (AES-GCM, PBKDF2 600k).
5. On your other devices, tap **Import keyring**, enter the password, and they sync.

Each device writes only its own play log, so listening history never conflicts. Files over 100 MB (GitHub's limit) stay on the device they were added on.

## Files
Plain HTML, CSS and JS with no build step: `tags.js` (ID3/FLAC/Ogg/MP4 tags), `db.js` (IndexedDB + OPFS), `sync.js`, `keyring.js`, `stats.js`, `uptime.js`, `app.js`, and `sw.js` (offline cache; bump `V` when files change). Font: Figtree (OFL, `fonts/`). Icons: Phosphor (MIT, `icons-LICENSE.txt`).
