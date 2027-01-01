[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot
$out = Join-Path $repoRoot "artifacts\windows-accessibility-events\build"
New-Item -ItemType Directory -Path $out -Force | Out-Null
$report = Join-Path $out "build-report.json"
$buildLog = Join-Path $out "windows-events-build.log"
$regressionLog = Join-Path $out "windows-events-adapter-regression.log"

function Write-JsonFile {
    param([string]$Path, [object]$Value)
    $json = $Value | ConvertTo-Json -Depth 8 -Compress
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $json + "`n", $utf8)
}

function Write-SkippedReport {
    param([string]$Reason)
    $payload = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-accessibility-windows-uia-delivered-events-build"
        platform = "windows"
        status = "skipped"
        reason = $Reason
        route = "scripts/windows-accessibility-events/build-windows-events.ps1"
        compile = [ordered]@{
            status = "skipped"
            source = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
            hostExecutable = ""
            clientExecutable = ""
            regressionExecutable = ""
            compiled = $false
            linked = $false
            systemLibraries = @()
            log = "artifacts/windows-accessibility-events/build/windows-events-build.log"
        }
        adapterRegression = [ordered]@{
            status = "skipped"
            log = "artifacts/windows-accessibility-events/build/windows-events-adapter-regression.log"
        }
        osKeyboardFocusObserved = $false
        screenReaderObserved = $false
        inspectorObserved = $false
        physicalDesktopL3Observed = $false
        evidenceBoundary = "windows-uia-delivered-events-build-not-delivery-observation"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Host "SKIP: $Reason"
    exit 0
}

function Write-FailedReport {
    param([string]$Reason)
    $payload = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-accessibility-windows-uia-delivered-events-build"
        platform = "windows"
        status = "failed"
        reason = $Reason
        route = "scripts/windows-accessibility-events/build-windows-events.ps1"
        compile = [ordered]@{
            status = "failed"
            source = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
            hostExecutable = ""
            clientExecutable = ""
            regressionExecutable = ""
            compiled = $false
            linked = $false
            systemLibraries = @(
                "UIAutomationCore.lib",
                "UIAutomationClient.lib",
                "OleAut32.lib",
                "Ole32.lib",
                "User32.lib",
                "Kernel32.lib",
                "Version.lib",
                "Advapi32.lib"
            )
            log = "artifacts/windows-accessibility-events/build/windows-events-build.log"
        }
        adapterRegression = [ordered]@{
            status = "failed"
            log = "artifacts/windows-accessibility-events/build/windows-events-adapter-regression.log"
        }
        osKeyboardFocusObserved = $false
        screenReaderObserved = $false
        inspectorObserved = $false
        physicalDesktopL3Observed = $false
        evidenceBoundary = "windows-uia-delivered-events-build-not-delivery-observation"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Error $Reason
    exit 1
}

if ($env:OS -ne "Windows_NT") {
    Write-SkippedReport "SKIP: Windows UIA delivered-events build route requires Windows"
}
foreach ($tool in @("cl.exe", "link.exe", "lib.exe")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-SkippedReport "SKIP: MSVC build tools ($tool) are unavailable"
    }
}

$includeDirs = @()
$libDirs = @()
foreach ($dir in ($env:INCLUDE -split ";")) {
    if (-not [string]::IsNullOrWhiteSpace($dir)) {
        if ((Test-Path -LiteralPath (Join-Path $dir "UIAutomationCore.h")) -and
            (Test-Path -LiteralPath (Join-Path $dir "UIAutomationClient.h"))) {
            $includeDirs += $dir
        }
    }
}
foreach ($dir in ($env:LIB -split ";")) {
    if (-not [string]::IsNullOrWhiteSpace($dir)) {
        if ((Test-Path -LiteralPath (Join-Path $dir "UIAutomationCore.lib")) -and
            (Test-Path -LiteralPath (Join-Path $dir "UIAutomationClient.lib"))) {
            $libDirs += $dir
        }
    }
}
if ($includeDirs.Count -eq 0 -or $libDirs.Count -eq 0) {
    Write-SkippedReport "SKIP: Windows SDK UIAutomationCore/UIAutomationClient headers or import libraries are unavailable"
}

$engineSrc = "moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
$engineHdrDir = "moui_sun_renderer/accessibility/host_engine/native"
$adapterSrc = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
$adapterHdrDir = "moui_sun_renderer/accessibility/windows/native"
$eventsDir = "scripts/windows-accessibility-events"
$hostSrc = "scripts/windows-accessibility-events/windows-uia-delivered-events-host.cpp"
$clientSrc = "scripts/windows-accessibility-events/windows-uia-delivered-events-client.cpp"
$regressionSrc = "moui_sun_renderer/accessibility/windows/native/windows_accessibility_hwnd_regression.cpp"
$engineObj = Join-Path $out "windows-accessibility-engine.obj"
$adapterObj = Join-Path $out "windows-uia-delivered-events-adapter.obj"
$hostObj = Join-Path $out "windows-uia-delivered-events-host.obj"
$clientObj = Join-Path $out "windows-uia-delivered-events-client.obj"
$regressionObj = Join-Path $out "windows-uia-delivered-events-adapter-regression.obj"
$hostExe = Join-Path $out "windows-uia-delivered-events-host.exe"
$clientExe = Join-Path $out "windows-uia-delivered-events-client.exe"
$regressionExe = Join-Path $out "windows-uia-delivered-events-adapter-regression.exe"

# Clear inherited CL/LINK flags from MoonBit tooling. INCLUDE and LIB from the
# MSVC setup remain active for Windows SDK headers, import libraries and CRT.
$env:CL = ""
$env:LINK = ""

function Invoke-Native {
    param([string]$Label, [string]$Tool, [string[]]$Arguments)
    Write-Host $Label
    & $Tool @Arguments *>> $buildLog
    if ($LASTEXITCODE -ne 0) {
        $tail = if (Test-Path -LiteralPath $buildLog) {
            (Get-Content -LiteralPath $buildLog -Tail 40) -join "`n"
        } else { "" }
        throw "$Label failed (exit $LASTEXITCODE): $tail"
    }
}

try {
    Invoke-Native "Compiling shared pure-C host engine" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        "/I$engineHdrDir", "/c", $engineSrc, "/Fo:$engineObj"
    )
    Invoke-Native "Compiling Sun Windows UIA adapter" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$adapterHdrDir", "/I$engineHdrDir", "/I$eventsDir",
        "/c", $adapterSrc, "/Fo:$adapterObj"
    )
    Invoke-Native "Compiling delivered-events host" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$eventsDir", "/I$engineHdrDir", "/I$adapterHdrDir",
        "/c", $hostSrc, "/Fo:$hostObj"
    )
    Invoke-Native "Compiling separate UIA event client" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$eventsDir", "/c", $clientSrc, "/Fo:$clientObj"
    )
    Invoke-Native "Linking delivered-events host" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$hostExe",
        $engineObj, $adapterObj, $hostObj,
        "UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib",
        "Kernel32.lib", "Version.lib", "Advapi32.lib"
    )
    Invoke-Native "Linking separate UIA event client" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$clientExe",
        $clientObj,
        "UIAutomationCore.lib", "UIAutomationClient.lib", "OleAut32.lib",
        "Ole32.lib", "User32.lib", "Kernel32.lib"
    )
    Invoke-Native "Compiling adapter HWND regression" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$eventsDir", "/I$engineHdrDir", "/I$adapterHdrDir",
        "/c", $regressionSrc, "/Fo:$regressionObj"
    )
    Invoke-Native "Linking adapter HWND regression" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$regressionExe",
        $engineObj, $adapterObj, $regressionObj,
        "UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib",
        "Kernel32.lib"
    )
}
catch {
    Write-FailedReport "Windows UIA delivered-events compile/link failed; see artifacts/windows-accessibility-events/build/windows-events-build.log"
}

& $regressionExe *> $regressionLog
if ($LASTEXITCODE -ne 0) {
    Write-FailedReport "adapter HWND/regression test failed; see artifacts/windows-accessibility-events/build/windows-events-adapter-regression.log"
}

$payload = [ordered]@{
    schemaVersion = 1
    kind = "moui-sun-accessibility-windows-uia-delivered-events-build"
    platform = "windows"
    status = "passed"
    reason = ""
    route = "scripts/windows-accessibility-events/build-windows-events.ps1"
    compile = [ordered]@{
        status = "passed"
        source = $adapterSrc
        hostExecutable = "artifacts/windows-accessibility-events/build/windows-uia-delivered-events-host.exe"
        clientExecutable = "artifacts/windows-accessibility-events/build/windows-uia-delivered-events-client.exe"
        regressionExecutable = "artifacts/windows-accessibility-events/build/windows-uia-delivered-events-adapter-regression.exe"
        compiled = $true
        linked = $true
        systemLibraries = @(
            "UIAutomationCore.lib",
            "UIAutomationClient.lib",
            "OleAut32.lib",
            "Ole32.lib",
            "User32.lib",
            "Kernel32.lib",
            "Version.lib",
            "Advapi32.lib"
        )
        log = "artifacts/windows-accessibility-events/build/windows-events-build.log"
    }
    adapterRegression = [ordered]@{
        status = "passed"
        log = "artifacts/windows-accessibility-events/build/windows-events-adapter-regression.log"
    }
    osKeyboardFocusObserved = $false
    screenReaderObserved = $false
    inspectorObserved = $false
    physicalDesktopL3Observed = $false
    evidenceBoundary = "windows-uia-delivered-events-build-not-delivery-observation"
}
Write-JsonFile -Path $report -Value $payload
Write-Host "Windows UIA delivered-events host/client/adapter regression compiled, linked and passed."
