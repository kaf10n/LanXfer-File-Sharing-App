# Build the standalone Windows launcher for the iPhone Safari web edition.
# Uses only the in-box .NET Framework 4 csc.exe; no downloads or extra tooling.
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $PSScriptRoot "LanXferWeb.cs"
$icon = Join-Path $root "apps\app\assets\lanxfer.ico"
$outDir = Join-Path $root "dist\windows"
$output = Join-Path $outDir "LanXfer-Web.exe"

$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) { throw ".NET Framework 4 csc.exe not found." }
if (-not (Test-Path $icon)) { throw "Icon not found: $icon" }

New-Item -ItemType Directory -Force -Path $outDir | Out-Null

& $csc /nologo /target:winexe /optimize+ /platform:anycpu `
    "/out:$output" `
    "/win32icon:$icon" `
    /reference:System.dll,System.Windows.Forms.dll `
    $source
if ($LASTEXITCODE -ne 0) { throw "csc.exe failed with exit code $LASTEXITCODE" }

Write-Output "Built: $output ($([math]::Round((Get-Item $output).Length / 1KB)) KB)"
