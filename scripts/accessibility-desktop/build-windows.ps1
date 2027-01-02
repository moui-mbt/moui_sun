[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot
$out = Join-Path $repoRoot "artifacts\accessibility-hosts"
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
        kind = "moui-sun-accessibility-desktop-build"
        platform = "windows"
        status = "skipped"
        reason = $Reason
        route = "scripts/accessibility-desktop/build-windows.ps1"
        compile = [ordered]@{
            status = "skipped"
            source = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
            archive = ""
            compiled = $false
            linked = $false
            systemLibraries = @()
        }
        hostEngineTest = [ordered]@{ status = "skipped"; report = "" }
        runtimeProbe = [ordered]@{
            status = "skipped"
            report = ""
            reason = "SKIP: native runtime probe was not run"
        }
        screenReaderObserved = $false
        inspectorObserved = $false
        evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Host "SKIP: $Reason"
    exit 0
}

function Write-FailedReport {
    param([string]$Reason)
    $payload = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-accessibility-desktop-build"
        platform = "windows"
        status = "failed"
        reason = $Reason
        route = "scripts/accessibility-desktop/build-windows.ps1"
        compile = [ordered]@{
            status = "failed"
            source = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
            archive = ""
            compiled = $false
            linked = $false
            systemLibraries = @("UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib", "Kernel32.lib", "Version.lib", "Advapi32.lib")
        }
        hostEngineTest = [ordered]@{ status = "failed"; report = "" }
        runtimeProbe = [ordered]@{
            status = "failed"
            report = ""
            reason = "native runtime probe was not reached"
        }
        screenReaderObserved = $false
        inspectorObserved = $false
        evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
    }
    Write-JsonFile -Path $report -Value $payload
    Write-Error $Reason
    exit 1
}

if ($env:OS -ne "Windows_NT") {
    Write-SkippedReport "SKIP: Windows UIA build route requires Windows"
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
        if (Test-Path -LiteralPath (Join-Path $dir "UIAutomationCore.h")) {
            $includeDirs += $dir
        }
    }
}
foreach ($dir in ($env:LIB -split ";")) {
    if (-not [string]::IsNullOrWhiteSpace($dir)) {
        if (Test-Path -LiteralPath (Join-Path $dir "UIAutomationCore.lib")) {
            $libDirs += $dir
        }
    }
}
if ($includeDirs.Count -eq 0 -or $libDirs.Count -eq 0) {
    Write-SkippedReport "SKIP: Windows SDK UIAutomationCore headers or import library are unavailable"
}

$engineSrc = "moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c"
$engineHdrDir = "moui_sun_renderer/accessibility/host_engine/native"
$shimSrc = "moui_sun_renderer/accessibility/windows/native/windows_accessibility.cpp"
$shimHdrDir = "moui_sun_renderer/accessibility/windows/native"
$engineObj = Join-Path $out "windows-accessibility-engine.obj"
$shimObj = Join-Path $out "windows-accessibility.obj"
$probeObj = Join-Path $out "windows-native-probe.obj"
$runtimeProbeObj = Join-Path $out "windows-runtime-probe.obj"
$separateHostObj = Join-Path $out "windows-uia-separate-host.obj"
$separateClientObj = Join-Path $out "windows-uia-separate-client.obj"
$engineTestObj = Join-Path $out "windows-host-engine-test.obj"
$testExe = Join-Path $out "host-engine-test-windows.exe"
$probeExe = Join-Path $out "native-probe-windows.exe"
$runtimeProbeExe = Join-Path $out "windows-uia-roundtrip-probe.exe"
$separateHostExe = Join-Path $out "windows-uia-separate-host.exe"
$separateClientExe = Join-Path $out "windows-uia-separate-client.exe"
$archive = Join-Path $out "libmoui_sun_windows_accessibility_bridge.lib"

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
    Invoke-Native "Compiling shared host engine" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        "/I$engineHdrDir", "/c", $engineSrc, "/Fo:$engineObj"
    )
    Invoke-Native "Compiling Windows UIA COM shim" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$shimHdrDir", "/I$engineHdrDir", "/c", $shimSrc, "/Fo:$shimObj"
    )
    Invoke-Native "Archiving Windows UIA bridge" "lib.exe" @(
        "/nologo", "/OUT:$archive", $shimObj
    )
    Invoke-Native "Compiling native runtime probe" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        '/DMOUI_NATIVE_PROBE_PLATFORM="windows"',
        "/DMOUI_NATIVE_PROBE_SYMBOL=moui_windows_a11y_native_probe",
        "/c", "scripts\accessibility-desktop\native_probe.c", "/Fo:$probeObj"
    )
    Invoke-Native "Linking Windows UIA bridge and runtime probe against system libraries" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$probeExe",
        $engineObj, $shimObj, $probeObj,
        "UIAutomationCore.lib", "OleAut32.lib", "User32.lib", "Kernel32.lib"
    )
    Invoke-Native "Compiling Windows UIA runtime round-trip probe" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$shimHdrDir", "/I$engineHdrDir", "/I scripts\accessibility-desktop",
        "/c", "scripts\accessibility-desktop\windows_runtime_probe.cpp",
        "/Fo:$runtimeProbeObj"
    )
    Invoke-Native "Linking Windows UIA runtime round-trip probe against system libraries" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$runtimeProbeExe",
        $engineObj, $shimObj, $runtimeProbeObj,
        "UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib", "Kernel32.lib",
        "Version.lib", "Advapi32.lib"
    )
    Invoke-Native "Compiling Windows UIA separate-client host" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$shimHdrDir", "/I$engineHdrDir", "/I scripts\accessibility-desktop",
        "/c", "scripts\accessibility-desktop\windows-uia-separate-host.cpp",
        "/Fo:$separateHostObj"
    )
    Invoke-Native "Linking Windows UIA separate-client host against system libraries" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$separateHostExe",
        $engineObj, $shimObj, $separateHostObj,
        "UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib", "Kernel32.lib",
        "Version.lib", "Advapi32.lib"
    )
    Invoke-Native "Compiling Windows UIA separate client executable" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I scripts\accessibility-desktop",
        "/c", "scripts\accessibility-desktop\windows-uia-separate-client.cpp",
        "/Fo:$separateClientObj"
    )
    Invoke-Native "Linking Windows UIA separate client executable against system libraries" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$separateClientExe",
        $separateClientObj,
        "UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib", "Kernel32.lib"
    )
    Invoke-Native "Compiling deterministic host-engine test" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
        "/I$engineHdrDir", "/c", "scripts\accessibility-desktop\host_engine_test.c",
        "/Fo:$engineTestObj"
    )
    Invoke-Native "Linking deterministic host-engine test" "link.exe" @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$testExe", $engineObj, $engineTestObj
    )
}
catch {
    Write-FailedReport "Windows UIA shim compile/link failed; see artifacts/accessibility-hosts/windows-build.log"
}

& $testExe windows $engineReport *> $engineLog
if ($LASTEXITCODE -ne 0) {
    Write-FailedReport "deterministic Windows host-engine test failed; see artifacts/accessibility-hosts/windows-host-engine.log"
}
& $probeExe > $runtimeReport 2> $runtimeLog
if ($LASTEXITCODE -ne 0) {
    Write-FailedReport "Windows native runtime probe failed to run; see artifacts/accessibility-hosts/native-runtime-windows.json"
}

$payload = [ordered]@{
    schemaVersion = 1
    kind = "moui-sun-accessibility-desktop-build"
    platform = "windows"
    status = "passed"
    reason = ""
    route = "scripts/accessibility-desktop/build-windows.ps1"
    compile = [ordered]@{
        status = "passed"
        source = $shimSrc
        archive = "artifacts/accessibility-hosts/libmoui_sun_windows_accessibility_bridge.lib"
        compiled = $true
        linked = $true
        systemLibraries = @("UIAutomationCore.lib", "OleAut32.lib", "Ole32.lib", "User32.lib", "Kernel32.lib", "Version.lib", "Advapi32.lib")
        log = "artifacts/accessibility-hosts/windows-build.log"
    }
    hostEngineTest = [ordered]@{
        status = "passed"
        report = "artifacts/accessibility-hosts/host-engine-windows.json"
        log = "artifacts/accessibility-hosts/windows-host-engine.log"
    }
    runtimeProbe = [ordered]@{
        status = "recorded"
        report = "artifacts/accessibility-hosts/native-runtime-windows.json"
        log = "artifacts/accessibility-hosts/native-runtime-windows.log"
    }
    screenReaderObserved = $false
    inspectorObserved = $false
    evidenceBoundary = "compile-link-and-deterministic-host-engine-not-native-runtime-inspector-or-screen-reader"
}
Write-JsonFile -Path $report -Value $payload
Write-Host "Windows UIA bridge compiled/linked and deterministic host-engine test passed."
