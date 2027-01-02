[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

$out = Join-Path $repoRoot "artifacts\ime-windows-tsf\native"
New-Item -ItemType Directory -Path $out -Force | Out-Null

$buildReportPath = Join-Path $out "build-report.json"
$environmentPath = Join-Path $out "environment.json"
$buildLogPath = Join-Path $out "build.log"
$probeExe = Join-Path $out "windows-tsf-composition-probe.exe"
$probeExeRelative = "artifacts/ime-windows-tsf/native/windows-tsf-composition-probe.exe"
$buildLogRelative = "artifacts/ime-windows-tsf/native/build.log"

$engineSource = "moui_sun_renderer/input/ime/host_engine/native/ime_engine.c"
$engineHeaderDir = "moui_sun_renderer/input/ime/host_engine/native"
$shimSource = "moui_sun_renderer/input/ime/windows/native/windows_ime.cpp"
$shimHeaderDir = "moui_sun_renderer/input/ime/windows/native"
$probeSource = "scripts/ime-windows/windows-tsf-composition-probe.cpp"
$buildRoute = "scripts/ime-windows/build-windows-tsf-probe.ps1"
$evidenceBoundary =
    "windows-visible-window-tsf-ime-key-driven-composition-not-candidate-ui-not-physical-desktop-L3"
$buildPassedReason =
    "Compiled and linked the Windows visible-window TSF Microsoft IME composition probe against the Sun Windows WndProc shim and shared host engine; the build step does not claim a composition observation."

$requiredHeaders = @(
    "imm.h", "winuser.h", "windows.h", "msctf.h", "objbase.h", "oleauto.h"
)
$requiredLibraries = @(
    "Imm32.lib", "User32.lib", "Gdi32.lib", "Ole32.lib", "OleAut32.lib",
    "Uuid.lib", "Kernel32.lib", "Advapi32.lib"
)

$utf8 = New-Object System.Text.UTF8Encoding($false)
$buildLog = ""

function Write-JsonFile {
    param([string]$Path, [object]$Value)
    $json = $Value | ConvertTo-Json -Depth 8 -Compress
    [System.IO.File]::WriteAllText($Path, $json + "`n", $utf8)
}

function Append-BuildLog {
    param([string]$Message)
    [System.IO.File]::AppendAllText($buildLog, $Message + "`n", $utf8)
}

function Get-FirstNonEmpty {
    param([string[]]$Values, [string]$Fallback)
    foreach ($value in $Values) {
        if (-not [string]::IsNullOrWhiteSpace($value)) {
            return $value.Trim()
        }
    }
    return $Fallback
}

function Get-GeneratedAt {
    return (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
}

$osInfo = $null
try {
    $osInfo = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop
}
catch {
    $osInfo = $null
}

$osVersionFallback = [System.Environment]::OSVersion.Version.ToString()
$osBuildFallback = [System.Environment]::OSVersion.Version.Build.ToString()
$osCaptionFallback = [System.Environment]::OSVersion.VersionString
$osCaption = Get-FirstNonEmpty -Values @($osInfo.Caption, $osCaptionFallback) -Fallback "unknown"
$osVersion = Get-FirstNonEmpty -Values @($osInfo.Version, $osVersionFallback) -Fallback "unknown"
$osBuildNumber = Get-FirstNonEmpty -Values @($osInfo.BuildNumber, $osBuildFallback) -Fallback "unknown"
$runnerOs = Get-FirstNonEmpty `
    -Values @($env:RUNNER_OS, $(if ($env:OS -eq "Windows_NT") { "Windows" } else { "Linux" })) `
    -Fallback "unknown"
$runnerArch = Get-FirstNonEmpty `
    -Values @($env:RUNNER_ARCH, $env:PROCESSOR_ARCHITECTURE,
        [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()) `
    -Fallback "unknown"
$runnerName = Get-FirstNonEmpty `
    -Values @($env:RUNNER_NAME, $env:COMPUTERNAME, $env:HOSTNAME) `
    -Fallback "local-runner"
$imageOs = Get-FirstNonEmpty -Values @($env:ImageOS, $runnerOs) -Fallback "unknown"
$imageVersion = Get-FirstNonEmpty -Values @($env:ImageVersion, $osVersion) -Fallback "unknown"

$environment = [ordered]@{
    runnerOs = $runnerOs
    runnerArch = $runnerArch
    runnerName = $runnerName
    imageOs = $imageOs
    imageVersion = $imageVersion
    osCaption = $osCaption
    osVersion = $osVersion
    osBuildNumber = $osBuildNumber
}
Write-JsonFile -Path $environmentPath -Value $environment

$allFalseClaims = [ordered]@{
    visibleWindowTsfImeCompositionObserved = $false
    realTsfMicrosoftImeProfileActivated = $false
    realSendInputKeyInjectionObserved = $false
    realWmImeMessagesObserved = $false
    realOsCompositionReadbackObserved = $false
    realOsCommitReadbackObserved = $false
    editControlCommitTextObserved = $false
    sunShimEngineAcceptedEventsObserved = $false
    cleanupObserved = $false
    candidateWindowUiObserved = $false
    physicalDesktopL3Observed = $false
    hardwareGpuTimingObserved = $false
    timingClaimObserved = $false
    gatePassClaimed = $false
    superiorityClaimObserved = $false
    fullImeParityObserved = $false
    fullCrossPlatformParityObserved = $false
    screenReaderInspectorObserved = $false
    mobileInputObserved = $false
}

function Write-BuildReport {
    param(
        [string]$Status,
        [string]$Reason,
        $SkippedStage,
        $FailureStage,
        [string]$CompileStatus,
        [bool]$ExecutableBuilt,
        [bool]$Linked,
        [string]$GeneratorAt
    )
    $payload = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-ime-windows-tsf-composition-probe-build"
        platform = "windows"
        status = $Status
        reason = $Reason
        route = $buildRoute
        probeSource = $probeSource
        shimSource = $shimSource
        engineSource = $engineSource
        evidenceBoundary = $evidenceBoundary
        compile = [ordered]@{
            status = $CompileStatus
            compiler = "cl.exe"
            linker = "link.exe"
            engineSource = $engineSource
            shimSource = $shimSource
            probeSource = $probeSource
            executable = $probeExeRelative
            executableBuilt = $ExecutableBuilt
            linked = $Linked
            systemLibraries = $requiredLibraries
            log = $buildLogRelative
        }
        environment = $environment
        generatedAt = $GeneratorAt
        skippedStage = $SkippedStage
        failureStage = $FailureStage
        claims = $allFalseClaims
    }
    Write-JsonFile -Path $buildReportPath -Value $payload
}

function Write-SkippedBuild {
    param([string]$Stage, [string]$Reason)
    $generatedAt = Get-GeneratedAt
    Append-BuildLog $Reason
    Write-BuildReport -Status "skipped" -Reason $Reason -SkippedStage $Stage `
        -FailureStage $null -CompileStatus "skipped" -ExecutableBuilt $false `
        -Linked $false -GeneratorAt $generatedAt
    Write-Host $Reason
    exit 0
}

function Write-FailedBuild {
    param([string]$Stage, [string]$Reason)
    $generatedAt = Get-GeneratedAt
    Append-BuildLog $Reason
    Write-BuildReport -Status "failed" -Reason $Reason -SkippedStage $null `
        -FailureStage $Stage -CompileStatus "failed" -ExecutableBuilt $false `
        -Linked $false -GeneratorAt $generatedAt
    Write-Error $Reason -ErrorAction Continue
    exit 1
}

[System.IO.File]::WriteAllText($buildLogPath, "", $utf8)
$buildLog = $buildLogPath

$skipReasons = @{
    "windows-host" =
        "SKIP: Windows visible-window TSF Microsoft IME composition probe requires Windows"
    "msvc-build-tools" =
        "SKIP: MSVC build tools (cl.exe, link.exe, lib.exe) are unavailable"
    "windows-sdk-tsf" =
        "SKIP: Windows SDK IMM32/Win32/TSF/WinReg headers or import libraries are unavailable"
}

if ($env:OS -ne "Windows_NT") {
    Write-SkippedBuild "windows-host" $skipReasons["windows-host"]
}

foreach ($tool in @("cl.exe", "link.exe", "lib.exe")) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        Write-SkippedBuild "msvc-build-tools" $skipReasons["msvc-build-tools"]
    }
}

$includeValue = if ($null -eq $env:INCLUDE) { "" } else { [string]$env:INCLUDE }
$libValue = if ($null -eq $env:LIB) { "" } else { [string]$env:LIB }
$includeDirs = @()
$libDirs = @()
foreach ($dir in ($includeValue -split ";")) {
    if ([string]::IsNullOrWhiteSpace($dir)) {
        continue
    }
    $missingHeaders = @($requiredHeaders | Where-Object {
        -not (Test-Path -LiteralPath (Join-Path $dir $_))
    })
    if ($missingHeaders.Count -eq 0) {
        $includeDirs += $dir
    }
}
foreach ($dir in ($libValue -split ";")) {
    if ([string]::IsNullOrWhiteSpace($dir)) {
        continue
    }
    $missingLibraries = @($requiredLibraries | Where-Object {
        -not (Test-Path -LiteralPath (Join-Path $dir $_))
    })
    if ($missingLibraries.Count -eq 0) {
        $libDirs += $dir
    }
}
if ($includeDirs.Count -eq 0 -or $libDirs.Count -eq 0) {
    Write-SkippedBuild "windows-sdk-tsf" $skipReasons["windows-sdk-tsf"]
}

$env:CL = ""
$env:LINK = ""

$engineObj = Join-Path $out "windows-ime-engine.obj"
$shimObj = Join-Path $out "windows-ime-shim.obj"
$probeObj = Join-Path $out "windows-tsf-composition-probe.obj"

function Invoke-Native {
    param([string]$Label, [string]$Tool, [string[]]$Arguments)
    Write-Host $Label
    Append-BuildLog ("[$Tool] $Label")
    Append-BuildLog ($Arguments -join " ")
    & $Tool @Arguments *>> $buildLog
    if ($LASTEXITCODE -ne 0) {
        $tail = if (Test-Path -LiteralPath $buildLog) {
            (Get-Content -LiteralPath $buildLog -Tail 40) -join "`n"
        } else { "" }
        throw "$Label failed (exit $LASTEXITCODE): $tail"
    }
}

$currentStage = "compile"
try {
    Invoke-Native "Compiling shared IME host engine" "cl.exe" @(
        "/nologo", "/std:c11", "/O2", "/W4", "/DWIN32_LEAN_AND_MEAN",
        "/DNOMINMAX", "/I$engineHeaderDir", "/c", $engineSource,
        "/Fo:$engineObj"
    )
    Invoke-Native "Compiling Windows IMM32/WndProc shim" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$shimHeaderDir", "/I$engineHeaderDir", "/c", $shimSource,
        "/Fo:$shimObj"
    )
    Invoke-Native "Compiling Windows visible-window TSF composition probe" "cl.exe" @(
        "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
        "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX", "/D_CRT_SECURE_NO_WARNINGS",
        "/I$engineHeaderDir", "/I$shimHeaderDir", "/c", $probeSource,
        "/Fo:$probeObj"
    )
    $currentStage = "link"
    $linkArguments = @(
        "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$probeExe",
        $engineObj, $shimObj, $probeObj
    ) + $requiredLibraries
    Invoke-Native "Linking visible-window TSF composition probe against Sun shim and system libraries" "link.exe" $linkArguments
    if (-not (Test-Path -LiteralPath $probeExe) -or
        (Get-Item -LiteralPath $probeExe).Length -le 0) {
        throw "link.exe did not produce the probe executable at $probeExeRelative"
    }
}
catch {
    $reason = if ($currentStage -eq "link") {
        "Windows TSF composition probe link failed; see artifacts/ime-windows-tsf/native/build.log"
    } else {
        "Windows TSF composition probe compile failed; see artifacts/ime-windows-tsf/native/build.log"
    }
    Append-BuildLog ("Build stage failed: $($_.Exception.Message)")
    Write-FailedBuild $currentStage $reason
}

$generatedAt = Get-GeneratedAt
Append-BuildLog "Windows TSF composition probe compiled and linked."
Write-BuildReport -Status "passed" -Reason $buildPassedReason `
    -SkippedStage $null -FailureStage $null -CompileStatus "passed" `
    -ExecutableBuilt $true -Linked $true -GeneratorAt $generatedAt
Write-Host $buildPassedReason
exit 0
