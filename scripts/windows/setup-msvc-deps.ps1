[CmdletBinding()]
param(
    [string]$VcpkgRoot = ""
)

$ErrorActionPreference = "Stop"

function Find-VcVarsAll {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path -LiteralPath $vswhere)) {
        throw "vswhere.exe was not found. Install Visual Studio Build Tools."
    }
    $installPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ([string]::IsNullOrWhiteSpace($installPath)) {
        throw "Visual Studio C++ build tools were not found."
    }
    $vcvars = Join-Path $installPath "VC\Auxiliary\Build\vcvarsall.bat"
    if (-not (Test-Path -LiteralPath $vcvars)) {
        throw "vcvarsall.bat was not found: $vcvars"
    }
    return $vcvars
}

function Import-VcVarsEnvironment {
    param([string]$VcVarsAll)

    $lines = & cmd.exe /c "call `"$VcVarsAll`" x64 >nul && set"
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to import the MSVC environment."
    }
    $pathValue = ""
    foreach ($line in $lines) {
        $index = $line.IndexOf("=")
        if ($index -le 0) {
            continue
        }
        $name = $line.Substring(0, $index)
        $value = $line.Substring($index + 1)
        if ($name -ieq "Path") {
            if ([string]::IsNullOrWhiteSpace($pathValue) -or $value.Contains("VC\Tools\MSVC")) {
                $pathValue = $value
            }
            continue
        }
        [Environment]::SetEnvironmentVariable($name, $value, "Process")
        if (-not [string]::IsNullOrWhiteSpace($env:GITHUB_ENV)) {
            "$name=$value" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($pathValue)) {
        [Environment]::SetEnvironmentVariable("Path", $pathValue, "Process")
        [Environment]::SetEnvironmentVariable("PATH", $pathValue, "Process")
        if (-not [string]::IsNullOrWhiteSpace($env:GITHUB_ENV)) {
            "PATH=$pathValue" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
        }
    }
}

function Find-Vcpkg {
    param([string]$ExplicitRoot)

    foreach ($root in @($ExplicitRoot, $env:VCPKG_INSTALLATION_ROOT, $env:VCPKG_ROOT, "C:\vcpkg")) {
        if ([string]::IsNullOrWhiteSpace($root)) {
            continue
        }
        $candidate = Join-Path $root "vcpkg.exe"
        if (Test-Path -LiteralPath $candidate) {
            return (Resolve-Path -LiteralPath $root).Path
        }
    }
    $command = Get-Command vcpkg -ErrorAction SilentlyContinue
    if ($command) {
        return (Split-Path -Parent $command.Source)
    }
    throw "vcpkg was not found. Install vcpkg or pass -VcpkgRoot."
}

function Set-ProcessAndCiEnvironment {
    param(
        [string]$Name,
        [string]$Value
    )

    [Environment]::SetEnvironmentVariable($Name, $Value, "Process")
    if (-not [string]::IsNullOrWhiteSpace($env:GITHUB_ENV)) {
        "$Name=$Value" | Out-File -FilePath $env:GITHUB_ENV -Encoding utf8 -Append
    }
}

Import-VcVarsEnvironment (Find-VcVarsAll)
$vcpkgRoot = Find-Vcpkg $VcpkgRoot
$vcpkg = Join-Path $vcpkgRoot "vcpkg.exe"
& $vcpkg install zlib:x64-windows
if ($LASTEXITCODE -ne 0) {
    throw "vcpkg install zlib:x64-windows failed."
}

$tripletRoot = Join-Path $vcpkgRoot "installed\x64-windows"
$zlibHeader = Join-Path $tripletRoot "include\zlib.h"
$zlibLib = @(
    (Join-Path $tripletRoot "lib\z.lib"),
    (Join-Path $tripletRoot "lib\zlib.lib")
) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not (Test-Path -LiteralPath $zlibHeader) -or -not $zlibLib) {
    throw "zlib:x64-windows was not found under $tripletRoot."
}

Set-ProcessAndCiEnvironment "INCLUDE" "$(Join-Path $tripletRoot 'include');$env:INCLUDE"
Set-ProcessAndCiEnvironment "LIB" "$(Join-Path $tripletRoot 'lib');$env:LIB"
Set-ProcessAndCiEnvironment "PATH" "$(Join-Path $tripletRoot 'bin');$env:PATH"
Set-ProcessAndCiEnvironment "CC" "cl.exe"
Set-ProcessAndCiEnvironment "CXX" "cl.exe"
Set-ProcessAndCiEnvironment "CL" "/DNOMINMAX /experimental:c11atomics /utf-8 /wd4005 /DMOONBIT_FFI_EXPORT= $env:CL"
Set-ProcessAndCiEnvironment "LINK" "comdlg32.lib shell32.lib advapi32.lib ole32.lib user32.lib gdi32.lib dwrite.lib d2d1.lib $zlibLib /SUBSYSTEM:WINDOWS /ENTRY:mainCRTStartup"

Write-Host "MSVC and zlib are ready under $tripletRoot."
