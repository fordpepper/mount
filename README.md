# mount

A music player for your own files. Each folder you mount becomes one album with its cover. The cover wall starts in the bottom-right corner, next to your thumb, and grows upward. mount counts what you listen to, and from Dec 1 it shows your year as **uptime**.

**Open:** https://fordpepper.github.io/mount/. You can install it from the browser menu. After the first load everything the app needs is stored on the device, so it opens and plays offline (your music and covers are stored on the device too) and loads instantly.

## Use
- **Mount a folder:** use the button or drop folders onto the window. Every folder that holds audio becomes an album.
  - The album cover is `cover`/`folder`/`front.jpg` from the folder, otherwise the art embedded in the files, otherwise a generated cover.
  - **Change cover:** long-press an album (or ⋯ on its page) → Change cover. Choose the cover of any song in the album, upload your own picture, or pick one of six generated styles (roll other colours and shapes, add text if you like). Pictures sync like song covers; generated covers store only the style, a seed and the text, so every device draws the same one. The album's own cover stays available.
  - Files dropped without a folder go into an album named after their album tag, or "Singles".
- **Wall order:** pinned albums come first, then the ones you played last. Long-press or right-click a cover to play it next, add it to the queue, like, pin, redesign or remove it.
- **Songs:** tap a song to play its album from there. Long-press or right-click a song (or use its ⋯: on hover, or always with Settings → Look → Menu button on songs) to **play it next**, **add it to the queue**, like it, or go to its album. Swipe a song right (or use the heart in the player) to like it; albums have a heart on their page. Liked shows liked albums and songs. The player bar shuffles everything when nothing is playing, and the full player has a shuffle switch.
- **Up next:** the list button in the full player shows the songs to come, the next one lowest. Songs you queued come first, then the rest of the album or list. Tap one to play it, × to take it out. Shuffle keeps your queued songs next.
- **Quiet by default:** song titles leave out what's in ( ) and [ ]; track numbers, song lengths and artists under albums are off. Settings → Look turns each on, and sets how liked things show: a heart, a soft glow, or nothing.
- **Covers:** the wall shows album covers; the player shows each song's own embedded cover when it has one.
- **Back:** swipe it away to the left, anywhere on it, so your thumb never has to reach up; or push it up once it's scrolled to its bottom (pushing up first scrolls, then closes). Album, Liked and search pages, the player, Up next, Settings, the cover designer and uptime all follow your finger (or mouse) and close. Pulling down only scrolls. The small handle on top, Esc and your device's back close too.
- **Back to the bottom:** when a list is scrolled up away from its start, a round arrow button takes you back down.
- **Other gestures:** swipe a song right to like it; swipe the player bar sideways for next/previous and up to open the player; tap uptime cards to move between them.
- **One bar on phones:** only the player bar shows. Its last button (⋯) slides up search, Liked, sync and Settings; a tap anywhere else tucks them away. Wider screens show everything in one bar.
- **Search:** the magnifier in the bar opens a search field; it folds away again when empty. `/` jumps to it.
- **Volume:** there is no volume slider; use your device's. Every song is levelled to about -16 LUFS (measured once, in the background), so loud masters don't blast.
- **Colours:** the whole app, the browser bar and the tab icon take their colours from the song that is playing. While music plays, a soft light in those colours drifts up from the bottom-right corner, and it moves along when you scroll (transforms only, and they stop when the music does, or with reduced motion).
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
