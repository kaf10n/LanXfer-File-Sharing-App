# LanXfer WebRTC

[Open the public app](https://lanxfer.elizabeth-mi-8970.chatgpt.site/) in two browsers. Cloudflare serves the app through ChatGPT Sites. The [GitHub Pages mirror](https://kaf10n.github.io/LanXfer-File-Sharing-App/) remains available. No PC server, account, or IPA is required.

On Windows, run `./scripts/build-web-launcher.ps1` from the repository root in PowerShell. Open `dist/windows/LanXfer-Web.exe` to launch the mirror in an Edge app window or the default browser. Edge uses a dedicated profile in `%LOCALAPPDATA%\LanXfer\WebProfile` so extensions from your regular profile do not cover pairing controls. Earlier transfers and settings remain in the original browser profile. This separate launcher pairs with either web address. The original Windows app uses QUIC and cannot discover browser peers.

1. In the iPhone Home Screen app, tap **Scan QR code**, allow camera access and point it at the PC’s LanXfer QR code. The scanner reads frames locally and pairs inside the app. The iPhone Camera app may open a separate Safari session. If the camera is unavailable, type the PC’s code on the phone and tap **Connect**.
2. Compare the requesting code to the second screen before accepting the pairing.
3. Choose **Send Files** or **Send Folder**, review the selection and tap **Send**. The recipient approves each file and taps **Save** to keep it.
4. Keep both tabs open in the foreground while a transfer runs. If it stops part way, send the same file again and it continues from the bytes already on the other device. To invalidate an invite, use **More → Settings** (the More tab opens Settings) and reset the session.
5. To install on iPhone, open the main URL in Safari and choose **Share → Add to Home Screen → Open as Web App → Add**. Launch from the icon before pairing. Each new session has its own code. An existing GitHub Pages icon still opens the mirror. Add the new address separately to use Cloudflare.

## How it works

PeerJS Cloud handles signaling. WebRTC transports the files, using Cloudflare STUN alongside the ICE server configuration packaged with PeerJS. That configuration includes Google STUN and PeerJS TURN. Relays can carry encrypted traffic when direct connectivity fails. Availability depends on these services and both networks. Pair only with someone you trust. Peers and networking services may see network addresses. Do not publish your pairing code.

Received files stream into the browser's private file system in 1 MiB blocks, so size is bounded by free browser storage instead of memory. Only one block is held in memory at a time. Each write is confirmed before the next is queued, and the sender pauses when the receiver falls behind, so a large file does not build up in RAM. An interrupted transfer keeps what it wrote and resumes when the same file is offered again: the resume key is the file's name, size, modification time, first and last 64 KiB, matched against the blocks on disk, and it restarts on a 1 MiB boundary. Received copies stay for 24 hours, until removed with **Remove**, or until the browser reclaims the space. Browsers without a private file system fall back to memory and a 128 MiB ceiling. Folder selection creates a ZIP from up to 64 MiB of files, preserving relative paths. Empty directories are omitted. History lists transfers from this and earlier visits. There is no background delivery or native QUIC client support. The separate local-only HTTP app is still available via the parent directory.

## Build and deploy

Run `npm ci` and `npm run build` from `apps/web` with Node 22 or later. The output lives in `dist/site` at the repository root. Serve this directory over HTTPS or localhost. No secrets or API keys are needed.

Source lives on `codex/public`. For Cloudflare, set `LANXFER_BUILD_DIR` to the absolute path of the managed Site checkout’s `dist` directory before running the build. Publish the static output through the existing LanXfer Site. GitHub pushes do not update the managed Site automatically. No Cloudflare TURN subscription or Durable Object is required.

For the mirror, unset `LANXFER_BUILD_DIR` and check out `codex/pages` as a worktree at `dist/site` before building. Review the resulting static files and commit and push that worktree. Do not publish the repository root or the local HTTP server.

Run `npm run test:online` from `apps/web` with Microsoft Edge installed to test the build in two isolated browser contexts. The run checks a 2.1 MB round trip, an empty file, a 140 MiB transfer that is cancelled part way and resumed from the receiver's disk, a declined file, manual pairing, and a received copy that still opens after a reload. Set `APP_URL` to the deployed URL to test the live version. Set `SECOND_APP_URL` to the other deployment with a trailing slash to test pairing across hosts. Both modes use the public signaling service and synthetic files only.


Set TEST_SCANNER=only to test the in-app scanner using a simulated camera. The test checks permission denial, an unrelated QR link, cancellation, pairing without navigation and camera release.
