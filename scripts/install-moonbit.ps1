[CmdletBinding()]
param(
    [string]$Version,
    [string]$ToolchainFile = ".moonbit-toolchain"
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($Version)) {
    $toolchainPath = Join-Path (Split-Path $PSScriptRoot -Parent) $ToolchainFile
    if (-not (Test-Path -LiteralPath $toolchainPath)) {
        throw "Toolchain file not found: $toolchainPath"
    }
    $toolchain = Get-Content -LiteralPath $toolchainPath -Raw | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($toolchain.moonc)) {
        throw "Toolchain file is missing a valid moonc version: $toolchainPath"
    }
    $Version = $toolchain.moonc
}

$moonBin = Join-Path $env:USERPROFILE ".moon\bin\moon.exe"
$reuse = $false
if (Test-Path -LiteralPath $moonBin) {
    $installed = (& $moonBin version --all | Out-String)
    $reuse = $installed.Contains($Version)
}

if ($reuse) {
    Write-Host "Reusing MoonBit toolchain $Version"
} else {
    Write-Host "Installing MoonBit toolchain $Version"
    $env:MOONBIT_INSTALL_VERSION = $Version
    Invoke-RestMethod https://cli.moonbitlang.com/install/powershell.ps1 | Invoke-Expression
}

if (-not (Test-Path -LiteralPath $moonBin)) {
    throw "moon.exe not found at $moonBin"
}
$installed = (& $moonBin version --all | Out-String)
if (-not $installed.Contains($Version)) {
    throw "Installed MoonBit toolchain does not match $Version"
}
$binPath = Join-Path $env:USERPROFILE ".moon\bin"
$env:PATH = "$binPath;$env:PATH"
if ($env:GITHUB_PATH) {
    $binPath | Out-File -FilePath $env:GITHUB_PATH -Encoding utf8 -Append
}
