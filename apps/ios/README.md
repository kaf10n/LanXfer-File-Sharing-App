# LanXfer for iPhone

This experimental iPhone client uses SwiftUI and the same Rust QUIC transfer engine as Windows and Android. It targets iOS 17 or later. You can use a Windows PC and an iPhone for the first test.

## Get the build on Windows

1. Open the [iPhone workflow on this fork](https://github.com/kaf10n/LanXfer-File-Sharing-App/actions/workflows/ios.yml?query=branch%3Acodex%2Fios). Sign in to GitHub and select the latest successful run on `codex/ios`.
2. Under **Artifacts**, download **LanXfer-iPhone** and **LanXfer-Windows-CLI**. Extract the ZIP archives. Leave `LanXfer-unsigned.ipa` intact.
3. The IPA still needs your Apple signature. One third-party option is [AltStore Classic for Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows). Follow its guide to set up AltServer, pair your iPhone and enable Developer Mode. Only enter account details in software you trust. Keep credentials out of this repository and GitHub Actions.
4. Save the IPA in Files on the phone, e.g. by downloading the artifact from GitHub in Safari and extracting its ZIP. With AltServer running, open **AltStore Classic → My Apps → +**, select the IPA and let AltStore sign and install it. See [refreshing apps](https://faq.altstore.io/altstore-classic/your-altstore) for expiration and renewal.
5. Put the PC and phone on the same trusted home network. Ethernet on the PC is fine. Allow **Local Network** when iOS asks. Leave LanXfer open and the phone unlocked during transfers.

## First transfer from Windows to your iPhone

Open PowerShell in the folder containing `transfer-cli.exe`. The first command only tests the PC.

```powershell
.\transfer-cli.exe selftest --size-mb 8
```

On the phone, choose **Receive → Start receiving**. Note the IPv4 address and port, then expand **This session’s fingerprint**. Use the values on your own screen when prompted.

```powershell
"Hello from Windows" | Set-Content -Path .\hello-lanxfer.txt
$phone = Read-Host 'iPhone address with port'
$pin = Read-Host '64-character iPhone fingerprint'
.\transfer-cli.exe send --addr $phone --peer-fingerprint $pin --path .\hello-lanxfer.txt
```

Tap **Accept and save**. Open **Files → Browse → On My iPhone → LanXfer**. Look for a new `Transfer …` folder containing the text file. Try again with **Decline** and confirm that no new folder appears. Start a fresh session for each batch, using the new port and fingerprint.

## Send a file back to Windows

The CLI accepts the first connection automatically. Only run it briefly on a trusted network. To require a confirmation dialog on Windows, use the desktop LanXfer app instead.

```powershell
$folder = New-Item -ItemType Directory -Path ("received-" + [guid]::NewGuid())
ipconfig
.\transfer-cli.exe recv --bind 0.0.0.0:45454 --dest $folder.FullName --db "$($folder.FullName).db" --advertise
```

1. On iPhone, choose **Send → Choose files** and pick the text file.
2. Tap **Find nearby devices** and select your PC. If discovery fails, type the IPv4 address from the PC’s active network adapter followed by `:45454`. Use the real address in place of `0.0.0.0`.
3. Expand **Verify fingerprint** and paste the fingerprint printed on the PC. Tap **Send files**.
4. Check the new folder on Windows. The listener exits after one batch. Press **Ctrl+C** to stop a waiting listener.

If the connection times out, check local network access in Settings, Windows Firewall permissions for the CLI on private networks and whether guest Wi-Fi isolates clients. For cloud files, download a local copy in Files before sending.

## Development

The fork tracks the original project as `upstream`. Keep iPhone work on `codex/ios`. Pushing code to that branch triggers [.github/workflows/ios.yml](../../.github/workflows/ios.yml). The macOS job runs Rust tests, builds the static library, generates the Xcode project and packages a device IPA. The Windows job tests the bridge and builds the companion CLI.

To build locally on an Apple Silicon Mac with Xcode, Rust stable and XcodeGen installed, run these commands from the repository root.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
cargo test --locked -p lanxfer-ios
bash apps/ios/build.sh
bash apps/ios/build.sh simulator
```

Device output is `dist/iphoneos/LanXfer-unsigned.ipa`. Simulator output is `dist/iphonesimulator/LanXfer.app`. For Xcode signing, open the generated `apps/ios/LanXfer.xcodeproj` after building, select a development team and use your own bundle identifier. Regenerate after changing the Rust code or project settings.

## Scope of this first version

- One foreground batch at a time. Backgrounding the app stops a transfer. Retry interrupted batches from the beginning.
- Send files from Files, receive files and folders. Each approved batch is staged privately and moved into Documents after verification.
- IPv4 over QUIC, native Bonjour discovery and manual address entry. Always verify the receiver fingerprint before sending private data. Incoming senders are identified by network address, without a persistent trust relationship.
- Persistent pairing, a Share extension, Photos integration and App Store distribution remain future work.
