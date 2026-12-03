# mount

A music player for your own files. Each folder you mount becomes one album with its cover. The cover wall starts in the bottom-right corner, next to your thumb, and grows upward. mount counts what you listen to, and from Dec 1 it shows your year as **uptime**.

**Open:** https://fordpepper.github.io/mount/. You can install it from the browser menu. After the first load it works offline and loads instantly.

## Use
- **Mount a folder:** use the button or drop folders onto the window. Every folder that holds audio becomes an album.
  - The album cover is `cover`/`folder`/`front.jpg` from the folder, otherwise the art embedded in the files, otherwise a generated cover.
  - **Design a cover:** long-press an album (or ⋯ on its page) → Design a cover. Pick one of six generated styles, roll other colours and shapes, and add text if you like. Only the style, a seed and the text are stored, so every device draws the same cover. The album's own cover stays available.
  - Files dropped without a folder go into an album named after their album tag, or "Singles".
- **Wall order:** pinned albums come first, then the ones you played last. Long-press or right-click a cover to like, pin, redesign or remove it.
- **Songs:** tap a song to play its album from there. Swipe a song left (or use the heart in the player) to like it; albums have a heart on their page. Liked shows liked albums and songs. The player bar shuffles everything when nothing is playing, and the full player has a shuffle switch.
- **Quiet by default:** song titles leave out what's in ( ) and [ ]; track numbers, song lengths and artists under albums are off. Settings → Look turns each on, and sets how liked things show: a heart, a soft glow, or nothing.
- **Covers:** the wall shows album covers; the player shows each song's own embedded cover when it has one.
- **Back:** one gesture everywhere: pull it down. An album or Liked page by its header, the player, Settings, the cover designer and uptime all follow your finger (or mouse) down and close. The small handle on top of each does the same when clicked. Esc and your device's back work too.
- **Other gestures:** swipe a song left to like it; swipe the player bar sideways for next/previous and up to open the player; swipe the big cover sideways to skip; swipe uptime cards sideways.
- **Search:** the magnifier in the bar opens a search field; it folds away again when empty. `/` jumps to it.
- **Volume:** there is no volume slider; use your device's. Every song is levelled to about -16 LUFS (measured once, in the background), so loud masters don't blast.
- **Colours:** the whole app, the browser bar and the tab icon take their colours from the song that is playing. While music plays, soft lights in those colours drift behind everything (transforms only, and they stop when the music does, or with reduced motion).
- **Keys:** space plays and pauses, ←/→ seek, `/` searches, Esc goes back.

## Sync
Nothing goes online except syncing: the sync button in the bar, or automatic sync (on by default: at launch, shortly after changes, every 10 minutes). Your albums, album and song covers, likes, pins, designed covers and listening history are kept in a private GitHub repository. Covers arrive before the songs, and a sync only says "In sync" when every file arrived:

1. Create an empty private repository.
2. Create a fine-grained token with access to only that repository and the permission **Contents: read and write**.
3. Under Settings → Sync, tap **Set up with GitHub**, enter both, then tap **Save and sync**.
4. Under Settings → Sync, tap **Export keyring**. You get one `mount.keyring` file, locked with your password (AES-GCM, PBKDF2 600k).
5. On your other devices, tap **Import keyring**, enter the password, and they sync.

Each device writes only its own play log, so listening history never conflicts. Files over 100 MB (GitHub's limit) stay on the device they were added on.

## Files
Plain HTML, CSS and JS with no build step: `tags.js` (ID3/FLAC/Ogg/MP4 tags), `db.js` (IndexedDB + OPFS), `sync.js`, `keyring.js`, `stats.js`, `uptime.js`, `app.js`, and `sw.js` (offline cache; bump `V` when files change). Font: Figtree (OFL, `fonts/`). Icons: Phosphor (MIT, `icons-LICENSE.txt`).
