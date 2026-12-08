# LiquidGlass

A Spicetify theme that makes Spotify look a bit more like Apple Music. The whole app sits on frosted glass over a slow, blurred version of whatever album is playing, so every song recolours everything.

I made it for myself because I wanted Spotify to match the translucent look I have on the rest of my desktop. It turned out nice enough to share.

![Home](screenshots/preview.png)

| | |
|---|---|
| ![Artist page](screenshots/artist.png) | ![Home](screenshots/home-2.png) |
| ![Playlist](screenshots/playlist.png) | ![Full-screen lyrics](screenshots/lyrics-fullscreen.png) |

## What it does

- Moving, blurred album art behind the whole app (cross-fades when the song changes)
- Glass sidebar, main view, player bar and queue
- Glass right-click menus, settings dropdowns and search results
- Bigger lyrics with the current line highlighted
- Artist pages: the header photo fades in and fades out as you scroll
- Playlist colour bands blend into the album colours instead of clashing
- Full-screen mode shows a cover card with progress, title and artist
- The miniplayer button opens a small Apple Music-style player (cover, progress, controls)
- If you use [Spicy Lyrics](https://github.com/Spikerko/spicy-lyrics): hover-only controls, no big heart, thin progress bar, and a + button to add the song to one of your playlists
- Two colour schemes: `dark` (red accent) and `blue`

## Install

**Marketplace:** in Spotify go to Marketplace → Themes, search for LiquidGlass and install.

**Manually:**
1. Download this repo (Code → Download ZIP) and unzip it.
2. Copy the `LiquidGlass` folder into your Spicetify Themes folder
   (Windows: `%APPDATA%\spicetify\Themes`, macOS/Linux: `~/.config/spicetify/Themes`).
3. Run:
   ```
   spicetify config current_theme LiquidGlass color_scheme dark inject_theme_js 1
   spicetify apply
   ```

For the blue accent: `spicetify config color_scheme blue`, then `spicetify apply`.

## Notes

- Keep hardware acceleration on in Spotify (Settings → Compatibility). The blur runs on the GPU.
- Turn on Canvas in Spotify's settings if you want videos behind lyrics (with Spicy Lyrics).
- Spotify updates sometimes rename things the theme relies on. If something breaks, run `spicetify backup apply`, and open an issue with a screenshot if it's still broken.
- I've only tested it on Windows 11 with Spicetify 2.46.

To go back to normal: `spicetify config current_theme marketplace`, then `spicetify apply`.

Not affiliated with Spotify, Apple or Spicy Lyrics. MIT licence.
