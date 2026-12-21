# LanXfer in Safari

Run this PC-hosted version without installing an IPA. It works independently of the Rust native apps. Use a trusted local network and non-sensitive test files. HTTP traffic and the pairing code are unencrypted.

1. Install Node.js 22 or newer. On Windows, double-click **Start LanXfer.cmd**. The first run downloads the QR dependency. Alternatively run `npm ci` and `npm start` here.
2. Open [the dashboard](http://127.0.0.1:8787/) on the PC. Scan its QR code on the iPhone or open the displayed phone address in Safari and enter the code. Keep the PC awake.
3. In Safari tap **Share → Add to Home Screen → Open as Web App → Add**. See [Apple’s instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios). If the icon opens a fresh session, enter the code on the dashboard again.
4. Choose **Send Files** or **Send Folder** on Home, check the selection and tap **Send**. On the other device open **Transfers** and tap **Save**. Keep the sending page visible until uploads finish. Safari downloads are available in Files.
5. Save copies before selecting **Settings → End session** on the PC or closing the server. The session automatically ends after two hours. To reconnect later, start the PC server again and pair with its new code.

The layout, colors and vector paths follow the shared Android UI in `apps/app/ui`. Nearby devices counts connected web clients by IP address. History is limited to this session. Clearing history only hides the entries on this browser. Folder uploads use a ZIP to keep relative paths, skip empty directories and support up to 64 MiB before packaging. For larger folders or browsers without folder selection, create a ZIP first and send it as a file.

All paired browsers share one file list. Only selected files are copied into a temporary directory. Total capacity is 2 GiB or 200 files per session. Normal shutdown clears the directory. A crash or forced exit can leave temporary files behind. Anyone with the code on your network can join. Never expose the port to the internet.

The dashboard listens on loopback and the phone page on a private IPv4 address. If the server picks the wrong adapter, set `LANXFER_IP` to the PC’s LAN address before running `npm start`. If the PC address changes, recreate the Home Screen shortcut. If the phone cannot connect, check that both devices are on the same LAN, VPN settings allow local access and the router permits communication between clients.

Run `npm test` to test pairing, access checks and file transfers over local loopback.
