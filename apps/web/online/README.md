# LanXfer WebRTC

[Open the public app](https://lanxfer.elizabeth-mi-8970.chatgpt.site/) in two browsers. Cloudflare serves the app through ChatGPT Sites. The [GitHub Pages mirror](https://kaf10n.github.io/LanXfer-File-Sharing-App/) remains available. No PC server, account, or IPA is required.

1. Scan the first device's QR code using the second device, or type the first device's code into the second one and tap **Connect**.
2. Compare the requesting code to the second screen before accepting the pairing.
3. Choose **Send Files** or **Send Folder**, review the selection and tap **Send**. The recipient approves each file and taps **Save** to keep it.
4. Keep both tabs open in the foreground. Save files before reloading or closing the tab. To invalidate an invite, use **More → Settings** (the More tab opens Settings) and reset the session.
5. To install on iPhone, open the main URL in Safari and choose **Share → Add to Home Screen → Open as Web App → Add**. Launch from the icon before pairing. Each new session has its own code. An existing GitHub Pages icon still opens the mirror. Add the new address separately to use Cloudflare.

## How it works

PeerJS Cloud handles signaling. WebRTC transports the files, using the ICE server configuration packaged with PeerJS. That configuration includes Google STUN and PeerJS TURN. Relays can carry encrypted traffic when direct connectivity fails. Availability depends on these services and both networks. Pair only with someone you trust. Peers and networking services may see network addresses. Do not publish your pairing code.

The receiver holds at most 128 MiB per session in memory. Folder selection creates a ZIP from up to 64 MiB of files, preserving relative paths. Empty directories are omitted. History lasts for the current tab. There is no background delivery or native QUIC client support. The separate local-only HTTP app is still available via the parent directory.

## Build and deploy

Run `npm ci` and `npm run build` from `apps/web` with Node 22 or later. The output lives in `dist/site` at the repository root. Serve this directory over HTTPS or localhost. No secrets or API keys are needed.

Source lives on `codex/public`. For Cloudflare, set `LANXFER_BUILD_DIR` to the absolute path of the managed Site checkout’s `dist` directory before running the build. Publish the static output through the existing LanXfer Site. GitHub pushes do not update the managed Site automatically. No Cloudflare TURN subscription or Durable Object is required.

For the mirror, unset `LANXFER_BUILD_DIR` and check out `codex/pages` as a worktree at `dist/site` before building. Review the resulting static files and commit and push that worktree. Do not publish the repository root or the local HTTP server.

Run `npm run test:online` from `apps/web` with Microsoft Edge installed to test the build in two isolated browser contexts. Set `APP_URL` to the deployed URL to test the live version. Both modes use the public signaling service and synthetic files only.
