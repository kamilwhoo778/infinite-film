# PadTorrent 0.4.0

A native torrent client for iPadOS 18 and later.

## What's new in 0.4.0

- **File selection.** After a torrent's metadata arrives, PadTorrent asks which
  files to download. Folders show as a tree with tri-state checkboxes, sizes and
  a filter field, plus All / None / Videos only shortcuts. Change the selection
  later from the transfer details; adding files to a finished torrent resumes it.
- **Built-in player (VLCKit).** Plays MKV, AVI, MP4, MOV, WebM, TS and more.
  Finished videos get a Play button in the list, the details screen, the swipe
  actions and the context menu. Fully downloaded files can play while the rest
  of the torrent is still downloading.
- **Subtitles.** Embedded tracks, plus external SRT, WebVTT, ASS and SSA. Files
  next to the video or in a `Subs` folder are loaded automatically (Czech and
  Slovak preferred). Import more from Files. Legacy Windows-1250 and ISO-8859-2
  subtitles are converted to UTF-8 so diacritics display correctly. Timing can
  be shifted in 0.5 s steps. Multiple audio tracks can be switched.
- **Background downloads.** Transfers keep running when you leave the app:
  - iPadOS 26+: a `BGContinuedProcessingTask` that the system shows as a Live
    Activity with progress and speed.
  - Every version: a silent, mixable audio session (`UIBackgroundModes` audio)
    so the engine isn't suspended. It stops when nothing is downloading and
    while the player is open. Switch it off in Settings.
  - Closing PadTorrent in the app switcher still stops all transfers.
- **Notifications** when a download finishes or when a torrent in the
  background is waiting for you to choose files.
- The app's own Live Activity is used only when the system task isn't running.

## Build

`iPadTorrent/build-on-mac.sh` builds an unsigned IPA on macOS with Xcode 26
(iOS 26 SDK) and Go 1.24. It downloads the newest stable MobileVLCKit from
CocoaPods (`VLCKIT_VERSION` pins a version), builds the Go engine as a C
archive, compiles the app and the Live Activity extension and packages:

- `PadTorrent-0.4.0-unsigned.ipa` with the Live Activity extension
- `PadTorrent-0.4.0-no-activity-unsigned.ipa` with one target for simple signing

`.github/workflows/build.yml` runs the same script on a `macos-26` GitHub runner
for every push to `main`, publishes the IPAs as a release and an artifact, and
copies the log and IPAs to the `builds` branch.

Sign the IPA with Sideloadly, AltStore or your own certificate. Keep the
extension identifier under the app identifier. The background task identifier
is `<bundle id>.transfers`; if your signing tool changes the bundle identifier,
the silent-audio fallback still keeps transfers running.

## Notes

The engine supports TCP, uTP, trackers, DHT and peer exchange. Files are stored
under On My iPad → PadTorrent → Torrents. Removing a transfer keeps its files.
MobileVLCKit is LGPL-2.1; its license is appended to THIRD-PARTY-NOTICES.txt.
