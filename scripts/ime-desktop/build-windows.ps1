[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot
$out = Join-Path $repoRoot "artifacts\ime-desktop"
New-Item -ItemType Directory -Path $out -Force | Out-Null
$report = Join-Path $out "windows-build.json"
$buildLog = Join-Path $out "windows-build.log"
$engineLog = Join-Path $out "windows-host-engine.log"
$engineReport = Join-Path $out "host-engine-windows.json"
$runtimeReport = Join-Path $out "native-runtime-windows.json"
$runtimeLog = Join-Path $out "native-runtime-windows.log"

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
        kind = "moui-sun-ime-desktop-build"
        platform = "windows"
        status = "skipped"
        reason = $Reason
        route = "scripts/ime-desktop/build-windows.ps1"
        compile = [ordered]@{
            status = "skipped"
            source = "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp"
            archive = ""
            compiled = $false
            linked = $false
            systemLibraries = @("Imm32.lib", "User32.lib", "Kernel32.lib")
        }
        hostEngineTest = [ordered]@{ status = "skipped"; report = "" }
        runtimeProbe = [ordered]@{
            status = "skipped"
            report = ""
            reason = "SKIP: native IME API runtime probe was not run"
        }
        imeCompositionObserved = $false
        candidateUiRenderingObserved = $false
        physicalDesktopL3Observed = $false
        evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Host $Reason
    exit 0
}

function Write-FailedReport {
    param([string]$Reason)
    $payload = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-ime-desktop-build"
        platform = "windows"
        status = "failed"
        reason = $Reason
        route = "scripts/ime-desktop/build-windows.ps1"
        compile = [ordered]@{
            status = "failed"
            source = "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp"
            archive = ""
            compiled = $false
            linked = $false
            systemLibraries = @("Imm32.lib", "User32.lib", "Kernel32.lib")
        }
        hostEngineTest = [ordered]@{ status = "failed"; report = "" }
        runtimeProbe = [ordered]@{
            status = "failed"
            report = ""
            reason = "native IME API runtime probe was not reached"
        }
        imeCompositionObserved = $false
        candidateUiRenderingObserved = $false
        physicalDesktopL3Observed = $false
        evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Error $Reason
    exit 1
}

if ($env:OS -ne "Windows_NT") {
    Write-SkippedReport "SKIP: Windows IMM32 build route requires Windows"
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
        if ((Test-Path -LiteralPath (Join-Path $dir "imm.h")) -and
            (Test-Path -LiteralPath (Join-Path $dir "winuser.h")) -and
            (Test-Path -LiteralPath (Join-Path $dir "windows.h"))) {
            $includeDirs += $dir
        }
    }
}
foreach ($dir in ($env:LIB -split ";")) {
    if (-not [string]::IsNullOrWhiteSpace($dir)) {
        if ((Test-Path -LiteralPath (Join-Path $dir "Imm32.lib")) -and
            (Test-Path -LiteralPath (Join-Path $dir "User32.lib")) -and
            (Test-Path -LiteralPath (Join-Path $dir "Kernel32.lib"))) {
            $libDirs += $dir
        }
    }
}
if ($includeDirs.Count -eq 0 -or $libDirs.Count -eq 0) {
    Write-SkippedReport "SKIP: Windows SDK IMM32/Win32 headers or import libraries are unavailable"
}

$engineSrc = "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c"
$engineHdrDir = "moui_sun_renderer/input/ime/host_engine/native"
$shimSrc = "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp"
$shimHdrDir = "moui_sun_renderer/input/ime/windows/native"
$engineObj = Join-Path $out "windows-ime-engine.obj"
$shimObj = Join-Path $out "windows-ime.obj"
$probeObj = Join-Path $out "windows-native-probe.obj"
$engineTestObj = Join-Path $out "windows-host-engine-test.obj"
$testExe = Join-Path $out "host-engine-test-windows.exe"
$probeExe = Join-Path $out "native-probe-windows.exe"
$archive = Join-Path $out "libmoui_sun_windows_ime_bridge.lib"

# Clear inherited CL/LINK flags that target MoonBit's GUI subsystem; INCLUDE and
# LIB from the MSVC setup remain active for the Windows SDK and CRT toolchain.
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
    Invoke-Native "Compiling shared IME host engine" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        "/I$engineHdrDir", "/c", $engineSrc, "/Fo:$engineObj"
    )
    Invoke-Native "Compiling Windows IMM32/WndProc shim" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$shimHdrDir", "/I$engineHdrDir", "/c", $shimSrc, "/Fo:$shimObj"
    )
    Invoke-Native "Archiving Windows IMM32 bridge" "lib.exe" @(
        "/nologo", "/OUT:$archive", $shimObj
    )
    Invoke-Native "Compiling native IME API runtime probe" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        '/DMOUI_NATIVE_PROBE_PLATFORM="windows"',
        "/DMOUI_NATIVE_PROBE_SYMBOL=moui_windows_ime_native_probe",
        "/c", "scripts\ime-desktop\native_probe.c", "/Fo:$probeObj"
    )
    Invoke-Native "Linking Windows IMM32 bridge and runtime probe against system libraries" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$probeExe",
        $engineObj, $shimObj, $probeObj,
        "Imm32.lib", "User32.lib", "Kernel32.lib"
    )
    Invoke-Native "Compiling deterministic pure-C IME host-engine test" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        "/I$engineHdrDir", "/c", "scripts\ime-desktop\host_engine_test.c",
        "/Fo:$engineTestObj"
    )
    Invoke-Native "Linking deterministic pure-C IME host-engine test" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$testExe", $engineObj, $engineTestObj
    )
}
catch {
    Write-FailedReport "Windows IMM32 shim compile/link failed; see artifacts/ime-desktop/windows-build.log"
}

& $testExe windows $engineReport *> $engineLog
if ($LASTEXITCODE -ne 0) {
    Write-FailedReport "deterministic Windows IME host-engine test failed; see artifacts/ime-desktop/windows-host-engine.log"
}
& $probeExe > $runtimeReport 2> $runtimeLog
if ($LASTEXITCODE -ne 0) {
    Write-FailedReport "Windows native IME API runtime probe failed to run; see artifacts/ime-desktop/native-runtime-windows.json"
}

$payload = [ordered]@{
    schemaVersion = 1
    kind = "moui-sun-ime-desktop-build"
    platform = "windows"
    status = "passed"
    reason = ""
    route = "scripts/ime-desktop/build-windows.ps1"
    compile = [ordered]@{
        status = "passed"
        source = $shimSrc
        archive = "artifacts/ime-desktop/libmoui_sun_windows_ime_bridge.lib"
        compiled = $true
        linked = $true
        systemLibraries = @("Imm32.lib", "User32.lib", "Kernel32.lib")
        log = "artifacts/ime-desktop/windows-build.log"
    }
    hostEngineTest = [ordered]@{
        status = "passed"
        report = "artifacts/ime-desktop/host-engine-windows.json"
        log = "artifacts/ime-desktop/windows-host-engine.log"
    }
    runtimeProbe = [ordered]@{
        status = "skipped"
        report = "artifacts/ime-desktop/native-runtime-windows.json"
        log = "artifacts/ime-desktop/native-runtime-windows.log"
        reason = "SKIP: native Win32 API probe completed, but no HWND, input-method session, composition, or candidate UI rendering was observed"
    }
    imeCompositionObserved = $false
    candidateUiRenderingObserved = $false
    physicalDesktopL3Observed = $false
    evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-ime-session-composition-or-candidate-ui"
}
Write-JsonFile -Path $report -Value $payload
Write-Host "Windows IMM32 bridge compiled/linked and deterministic host-engine test passed; runtime IME probe recorded SKIP."
