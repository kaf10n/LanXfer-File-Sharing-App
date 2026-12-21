# LanXfer WebRTC

[Open the public app](https://kaf10n.github.io/LanXfer-File-Sharing-App/) in two browsers. The site is hosted on GitHub Pages. No PC server, account, or IPA is required.

1. Scan the first device's QR code using the second device, or type the first device's code into the second one and tap **Connect**.
2. Compare the requesting code to the second screen before accepting the pairing.
3. Choose **Send Files** or **Send Folder**, review the selection and tap **Send**. The recipient approves each file and taps **Save** to keep it.
4. Keep both tabs open in the foreground. Save files before reloading or closing the tab. To invalidate an invite, use **More → Settings** (the More tab opens Settings) and reset the session.
5. To install on iPhone, open the main URL in Safari and choose **Share → Add to Home Screen → Open as Web App → Add**. Launch from the icon before pairing. Each new session has its own code.

## How it works

PeerJS Cloud handles signaling. WebRTC transports the files, using the ICE server configuration packaged with PeerJS. That configuration includes Google STUN and PeerJS TURN. Relays can carry encrypted traffic when direct connectivity fails. Availability depends on these services and both networks. Pair only with someone you trust. Peers and networking services may see network addresses. Do not publish your pairing code.

The receiver holds at most 128 MiB per session in memory. Folder selection creates a ZIP from up to 64 MiB of files, preserving relative paths. Empty directories are omitted. History lasts for the current tab. There is no background delivery or native QUIC client support. The separate local-only HTTP app is still available via the parent directory.

## Build and deploy

Run `npm ci` and `npm run build` from `apps/web` with Node 22 or later. The output lives in `dist/site` at the repository root. Serve this directory over HTTPS or localhost. No secrets or API keys are needed.

Source lives on `codex/public`. Pages serves the root of the separate `codex/pages` branch. For updates, check out that branch as a worktree at `dist/site` before building, review the resulting static files, and commit and push that worktree. Do not publish the repository root or the local HTTP server.

Run `npm run test:online` from `apps/web` with Microsoft Edge installed to test the build in two isolated browser contexts. Set `APP_URL` to the deployed URL to test the live version. Both modes use the public signaling service and synthetic files only.
