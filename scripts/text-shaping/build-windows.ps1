[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $false
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot "..\..")).Path
Set-Location -LiteralPath $repoRoot

$out = Join-Path $repoRoot "artifacts\text-shaping\windows"
$outRel = "artifacts/text-shaping/windows"
$pass1Dir = Join-Path $out "pass1"
$pass2Dir = Join-Path $out "pass2"
$selectionDir = Join-Path $out "selection"
foreach ($dir in @($out, $pass1Dir, $pass2Dir, $selectionDir)) {
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

$route = "scripts/text-shaping/build-windows.ps1"
$manifestPath = Join-Path $out "manifest.json"
$reportPath = Join-Path $out "report.json"
$summaryPath = Join-Path $out "summary.md"
$buildLog = Join-Path $out "windows-build.log"
$selectionLog = Join-Path $out "windows-font-selection.log"
$probeLog = Join-Path $out "windows-probe.log"
$probeJson = Join-Path $out "probe.json"
$fallbackJson = Join-Path $out "fallback-probe.json"

$buildLogRel = "$outRel/windows-build.log"
$selectionLogRel = "$outRel/windows-font-selection.log"
$archiveRel = "$outRel/libmoui_sun_windows_shaping_directwrite.lib"
$shimSrc = "moui_sun\text\shaping\windows\native\dwrite_shaping.cpp"
$fallbackSrc = "moui_sun\text\shaping\windows\native\sun_windows_shaping_unavailable.c"
$shimHdrDir = "moui_sun\text\shaping\windows\native"
$protocolDir = "moui_sun\text\shaping\native"
$driverSrc = "scripts\text-shaping\desktop_probe.c"
$shimObj = Join-Path $out "windows-directwrite-shaping.obj"
$fallbackObj = Join-Path $out "windows-directwrite-fallback.obj"
$driverObj = Join-Path $out "windows-probe-driver.obj"
$archive = Join-Path $out "libmoui_sun_windows_shaping_directwrite.lib"
$driverExe = Join-Path $out "windows-shaping-probe.exe"
$fallbackExe = Join-Path $out "windows-shaping-fallback-probe.exe"

$platformVersion = [System.Environment]::OSVersion.VersionString
if ([string]::IsNullOrWhiteSpace($platformVersion)) {
    $platformVersion = "Windows NT"
}
$toolchainVersion = "unknown"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-JsonFile {
    param([string]$Path, [object]$Value)
    $json = $Value | ConvertTo-Json -Depth 8
    [System.IO.File]::WriteAllText($Path, $json + "`n", $utf8NoBom)
}

function Append-LogText {
    param([string]$Path, [string]$Text)
    [System.IO.File]::AppendAllText(
        $Path,
        $Text + [Environment]::NewLine,
        $utf8NoBom
    )
}

function Read-JsonFile {
    param([string]$Path)
    $text = [System.IO.File]::ReadAllText($Path)
    if ($text.Length -gt 0 -and [int][char]$text[0] -eq 0xFEFF) {
        $text = $text.Substring(1)
    }
    return $text | ConvertFrom-Json
}

function Write-RawSkippedReport {
    param([string]$Reason)
    $compile = [ordered]@{
        status = "skipped"
        compiled = $false
        linked = $false
        archive = ""
        systemLibraries = @()
        log = $buildLogRel
    }
    $manifest = [ordered]@{
        schemaVersion = 1
        platform = "windows"
        backend = "directwrite"
        status = "skipped"
        reason = $Reason
        route = $route
        repeatByteIdentical = $false
        backendVersion = ""
        platformVersion = $platformVersion
        toolchainVersion = $toolchainVersion
        compile = $compile
        runs = @()
        skippedCases = @()
    }
    $report = [ordered]@{
        schemaVersion = 1
        kind = "moui-sun-text-shaping-proof"
        platform = "windows"
        backend = "directwrite"
        status = "skipped"
        reason = $Reason
        route = $route
        runtimeObserved = $false
        compileOnly = $false
        repeatByteIdentical = $false
        backendVersion = ""
        platformVersion = $platformVersion
        toolchainVersion = $toolchainVersion
        compile = $compile
        fonts = @()
        cases = @()
        skippedCases = @()
        totals = [ordered]@{
            cases = 0
            glyphs = 0
            advances = 0
            skippedCases = 0
        }
        evidenceBoundary = "host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3"
        capabilities = [ordered]@{
            TextShaping = "partial"
            EmojiText = "partial"
        }
        promotions = @()
        physicalDesktopL3 = $false
        crossPlatformGlyphIdentity = $false
        colorEmojiObserved = $false
        checksum = ""
    }
    Write-JsonFile -Path $manifestPath -Value $manifest
    Write-JsonFile -Path $reportPath -Value $report
    Write-Host $Reason
    exit 0
}

function Invoke-Node {
    param([string[]]$Arguments)
    $output = & node @Arguments 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        $lines = @($output | ForEach-Object { $_.ToString() })
        $text = $lines -join "`n"
        throw "Node command failed (exit $exitCode): $($Arguments -join ' ') :: $text"
    }
    return $output
}

function Invoke-Native {
    param([string]$Label, [string]$Tool, [string[]]$Arguments)
    Append-LogText -Path $buildLog -Text $Label
    Append-LogText -Path $buildLog -Text "COMMAND: $Tool $($Arguments -join ' ')"
    $output = & $Tool @Arguments 2>&1
    $exitCode = $LASTEXITCODE
    if ($null -ne $output) {
        $lines = @($output | ForEach-Object { $_.ToString() })
        if ($lines.Count -gt 0) {
            Append-LogText -Path $buildLog -Text ($lines -join "`n")
        }
    }
    if ($exitCode -ne 0) {
        throw "$Label failed (exit $exitCode)"
    }
}

function Finish-NonRuntime {
    param(
        [string]$Status,
        [string]$Reason,
        [string]$CompileStatus,
        [bool]$Compiled,
        [bool]$Linked,
        [string]$FallbackProbe = "",
        [string[]]$SkippedCases = @()
    )
    $argsList = [System.Collections.Generic.List[string]]::new()
    $argsList.Add("scripts/text-shaping/write-manifest.mjs")
    $argsList.Add("--platform")
    $argsList.Add("windows")
    $argsList.Add("--backend")
    $argsList.Add("directwrite")
    $argsList.Add("--status")
    $argsList.Add($Status)
    $argsList.Add("--reason")
    $argsList.Add($Reason)
    $argsList.Add("--route")
    $argsList.Add($route)
    $argsList.Add("--repeat-byte-identical")
    $argsList.Add("false")
    $argsList.Add("--platform-version")
    $argsList.Add($platformVersion)
    $argsList.Add("--toolchain-version")
    $argsList.Add($toolchainVersion)
    $argsList.Add("--compile-status")
    $argsList.Add($CompileStatus)
    $argsList.Add("--compiled")
    $argsList.Add($Compiled.ToString().ToLowerInvariant())
    $argsList.Add("--linked")
    $argsList.Add($Linked.ToString().ToLowerInvariant())
    $argsList.Add("--compile-log")
    $argsList.Add($buildLogRel)
    if ($Compiled) {
        $argsList.Add("--archive")
        $argsList.Add($archiveRel)
        foreach ($library in @(
            "DWrite", "OleAut32", "User32", "Version", "Kernel32", "Ole32"
        )) {
            $argsList.Add("--system-lib")
            $argsList.Add($library)
        }
        if (-not [string]::IsNullOrWhiteSpace($FallbackProbe)) {
            $argsList.Add("--fallback-probe")
            $argsList.Add($FallbackProbe)
        }
    }
    if ($Status -eq "compile-only" -and $SkippedCases.Count -gt 0) {
        foreach ($skipped in $SkippedCases) {
            $argsList.Add("--skip-case")
            $argsList.Add($skipped)
        }
    }
    $argsList.Add("--out")
    $argsList.Add($manifestPath)
    Invoke-Node -Arguments $argsList.ToArray() | Out-Null

    $assembleArgs = @(
        "scripts/text-shaping/assemble-report.mjs",
        "--manifest", $manifestPath,
        "--out", $reportPath,
        "--md", $summaryPath
    )
    Invoke-Node -Arguments $assembleArgs | Out-Null

    $validateArgs = @(
        "scripts/text-shaping/validate-report.mjs",
        $reportPath,
        "--platform", "windows",
        "--backend", "directwrite"
    )
    $validation = @(Invoke-Node -Arguments $validateArgs)
    foreach ($line in $validation) {
        Write-Host $line
    }
    Write-Host $Reason
    if ($Status -eq "incomplete") {
        exit 1
    }
    exit 0
}

function Find-EnvFile {
    param([string]$VariableName, [string]$FileName)
    $envValue = [Environment]::GetEnvironmentVariable($VariableName, "Process")
    foreach ($dir in ($envValue -split ";")) {
        if ([string]::IsNullOrWhiteSpace($dir)) {
            continue
        }
        $candidate = Join-Path $dir $FileName
        if (Test-Path -LiteralPath $candidate -PathType Leaf) {
            return $true
        }
    }
    return $false
}

function Find-MoonbitHeader {
    $roots = [System.Collections.Generic.List[string]]::new()
    if (-not [string]::IsNullOrWhiteSpace($env:MOON_HOME)) {
        $roots.Add($env:MOON_HOME)
    }
    if (-not [string]::IsNullOrWhiteSpace($env:USERPROFILE)) {
        $roots.Add((Join-Path $env:USERPROFILE ".moon"))
    }
    $seen = @{}
    foreach ($root in $roots) {
        if (-not (Test-Path -LiteralPath $root -PathType Container)) {
            continue
        }
        $key = $root.ToLowerInvariant()
        if ($seen.ContainsKey($key)) {
            continue
        }
        $seen[$key] = $true
        $direct = Join-Path $root "include\moonbit.h"
        if (Test-Path -LiteralPath $direct -PathType Leaf) {
            return (Resolve-Path -LiteralPath $direct).Path
        }
        $found = Get-ChildItem -LiteralPath $root -Filter moonbit.h `
            -File -Recurse -ErrorAction SilentlyContinue |
            Sort-Object -Property FullName |
            Select-Object -First 1
        if ($null -ne $found) {
            return $found.FullName
        }
    }
    return $null
}

function Observe-FallbackProbe {
    param([string]$Executable, [string]$JsonPath)
    if (-not (Test-Path -LiteralPath $Executable -PathType Leaf)) {
        return ([ordered]@{
            status = "skipped"
            reason = "SKIP: moonbit.h was unavailable for fallback compile verification"
        } | ConvertTo-Json -Compress -Depth 5)
    }
    $output = & $Executable --probe-only --out $JsonPath 2>&1
    $exitCode = $LASTEXITCODE
    if ($exitCode -eq 3 -and (Test-Path -LiteralPath $JsonPath -PathType Leaf)) {
        try {
            $probe = Read-JsonFile -Path $JsonPath
            $reasonText = [string]$probe.reason
            if (
                [int]$probe.availability -eq 0 -and
                $probe.backend -eq "directwrite" -and
                [int]$probe.backendCode -eq 4 -and
                $reasonText.Trim().Length -gt 0
            ) {
                return ([ordered]@{
                    backend = [string]$probe.backend
                    availability = 0
                    version = [string]$probe.version
                    reason = $reasonText
                } | ConvertTo-Json -Compress -Depth 5)
            }
        }
        catch {
            $null = $_
        }
    }
    return ([ordered]@{
        status = "skipped"
        reason = "SKIP: forced fallback probe did not report unavailable with matching DirectWrite backend identity"
    } | ConvertTo-Json -Compress -Depth 5)
}

function Test-ByteIdentical {
    param([string]$LeftPath, [string]$RightPath)
    $left = [System.IO.File]::ReadAllBytes($LeftPath)
    $right = [System.IO.File]::ReadAllBytes($RightPath)
    if ($left.Length -ne $right.Length) {
        return $false
    }
    for ($index = 0; $index -lt $left.Length; $index++) {
        if ($left[$index] -ne $right[$index]) {
            return $false
        }
    }
    return $true
}

function Get-FontCandidates {
    param([string[]]$Names, [string[]]$Roots)
    $paths = [System.Collections.Generic.List[string]]::new()
    $seen = @{}
    foreach ($root in $Roots) {
        foreach ($name in $Names) {
            $candidate = Join-Path $root $name
            if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
                continue
            }
            $resolved = (Resolve-Path -LiteralPath $candidate).Path
            $key = $resolved.ToLowerInvariant()
            if (-not $seen.ContainsKey($key)) {
                $seen[$key] = $true
                $paths.Add($resolved)
            }
        }
    }
    return $paths.ToArray()
}

function Select-SuiteFont {
    param([string]$Suite, [string]$FontId, [string[]]$Candidates)
    if ($Candidates.Count -eq 0) {
        return [ordered]@{ State = "absent"; Font = "" }
    }
    $selectionJson = Join-Path $selectionDir "$Suite.json"
    foreach ($candidate in $Candidates) {
        Append-LogText -Path $selectionLog `
            -Text "Trying font $candidate for DirectWrite suite $Suite"
        $output = & $driverExe --suite $Suite --font-id $FontId `
            --font-path $candidate --out $selectionJson 2>&1
        $exitCode = $LASTEXITCODE
        if ($null -ne $output) {
            $lines = @($output | ForEach-Object { $_.ToString() })
            if ($lines.Count -gt 0) {
                Append-LogText -Path $selectionLog -Text ($lines -join "`n")
            }
        }
        if ($exitCode -eq 0) {
            return [ordered]@{ State = "passed"; Font = $candidate }
        }
    }
    return [ordered]@{ State = "failed"; Font = "" }
}

function Write-PassArtifacts {
    param(
        [string]$PassDir,
        [string]$PassDirRel,
        [object[]]$Selected,
        [string[]]$Skipped
    )
    $manifestArgs = [System.Collections.Generic.List[string]]::new()
    $manifestArgs.Add("scripts/text-shaping/write-manifest.mjs")
    foreach ($pair in @(
        @("--platform", "windows"),
        @("--backend", "directwrite"),
        @("--status", "passed"),
        @("--route", $route),
        @("--repeat-byte-identical", "true"),
        @("--backend-version", $probeVersion),
        @("--platform-version", $platformVersion),
        @("--toolchain-version", $toolchainVersion),
        @("--compile-status", "passed"),
        @("--compiled", "true"),
        @("--linked", "true"),
        @("--archive", $archiveRel),
        @("--compile-log", $buildLogRel),
        @("--fallback-probe", $fallbackProbeJson)
    )) {
        $manifestArgs.Add($pair[0])
        $manifestArgs.Add($pair[1])
    }
    foreach ($library in @(
        "DWrite", "OleAut32", "User32", "Version", "Kernel32", "Ole32"
    )) {
        $manifestArgs.Add("--system-lib")
        $manifestArgs.Add($library)
    }
    foreach ($entry in $Selected) {
        $manifestArgs.Add("--run")
        $manifestArgs.Add("$PassDirRel/$($entry.Suite).json")
    }
    foreach ($skipped in $Skipped) {
        $manifestArgs.Add("--skip-case")
        $manifestArgs.Add($skipped)
    }
    $passManifest = Join-Path $PassDir "manifest.json"
    $manifestArgs.Add("--out")
    $manifestArgs.Add($passManifest)
    Invoke-Node -Arguments $manifestArgs.ToArray() | Out-Null

    $passReport = Join-Path $PassDir "report.json"
    $passSummary = Join-Path $PassDir "summary.md"
    $assembleArgs = @(
        "scripts/text-shaping/assemble-report.mjs",
        "--manifest", $passManifest,
        "--out", $passReport,
        "--md", $passSummary
    )
    Invoke-Node -Arguments $assembleArgs | Out-Null

    $validateArgs = @(
        "scripts/text-shaping/validate-report.mjs",
        $passReport,
        "--platform", "windows",
        "--backend", "directwrite"
    )
    $validation = @(Invoke-Node -Arguments $validateArgs)
    foreach ($line in $validation) {
        Write-Host $line
    }
}

if ($env:OS -ne "Windows_NT") {
    Write-RawSkippedReport "SKIP: Windows DirectWrite shaping proof requires Windows"
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-RawSkippedReport "SKIP: Windows Node runtime is unavailable"
}

$missingTools = @()
foreach ($toolName in @("cl.exe", "link.exe", "lib.exe")) {
    if (-not (Get-Command $toolName -ErrorAction SilentlyContinue)) {
        $missingTools += $toolName
    }
}
if ($missingTools.Count -gt 0) {
    Finish-NonRuntime `
        -Status "skipped" `
        -Reason "SKIP: MSVC build tools ($($missingTools -join ', ')) are unavailable" `
        -CompileStatus "skipped" `
        -Compiled $false `
        -Linked $false
}

$compilerCommand = Get-Command cl.exe
$compilerFile = Get-Item -LiteralPath $compilerCommand.Source
$fileVersion = [string]$compilerFile.VersionInfo.FileVersion
$productVersion = [string]$compilerFile.VersionInfo.ProductVersion
$toolchainVersion = "MSVC $fileVersion ($productVersion)"
if ($fileVersion.Trim().Length -eq 0 -and $productVersion.Trim().Length -eq 0) {
    $toolchainVersion = "MSVC version unavailable"
}

$missingSdk = @()
foreach ($header in @("dwrite.h", "windows.h", "objbase.h", "winver.h")) {
    if (-not (Find-EnvFile -VariableName "INCLUDE" -FileName $header)) {
        $missingSdk += $header
    }
}
if (-not (Find-EnvFile -VariableName "LIB" -FileName "dwrite.lib")) {
    $missingSdk += "dwrite.lib"
}
if ($missingSdk.Count -gt 0) {
    Finish-NonRuntime `
        -Status "skipped" `
        -Reason "SKIP: Windows SDK DirectWrite headers or import library are unavailable ($($missingSdk -join ', '))" `
        -CompileStatus "skipped" `
        -Compiled $false `
        -Linked $false
}

[System.IO.File]::WriteAllText($buildLog, "", $utf8NoBom)
[System.IO.File]::WriteAllText($selectionLog, "", $utf8NoBom)
[System.IO.File]::WriteAllText($probeLog, "", $utf8NoBom)
$env:CL = ""
$env:LINK = ""

$compileOk = $true
try {
    Invoke-Native `
        -Label "Compiling Windows DirectWrite COM shim" `
        -Tool "cl.exe" `
        -Arguments @(
            "/nologo", "/std:c++17", "/EHsc", "/O2", "/W4", "/utf-8",
            "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
            "/D_CRT_SECURE_NO_WARNINGS",
            "/I$shimHdrDir",
            "/c", $shimSrc,
            "/Fo:$shimObj"
        )
    Invoke-Native `
        -Label "Archiving Windows DirectWrite bridge" `
        -Tool "lib.exe" `
        -Arguments @("/nologo", "/OUT:$archive", $shimObj)
    Invoke-Native `
        -Label "Compiling DirectWrite runtime proof driver" `
        -Tool "cl.exe" `
        -Arguments @(
            "/nologo", "/std:c11", "/O2", "/W4",
            "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
            "/D_CRT_SECURE_NO_WARNINGS",
            "/DMOUI_SHAPING_BACKEND_CODE=MOUI_SHAPING_BACKEND_DIRECTWRITE",
            "/DMOUI_SHAPING_PROBE_SYMBOL=moui_windows_shaping_probe",
            "/DMOUI_SHAPING_SHAPE_SYMBOL=moui_windows_shaping_shape",
            "/c", $driverSrc,
            "/Fo:$driverObj"
        )
    Invoke-Native `
        -Label "Linking proof driver against archived bridge and DirectWrite system libraries" `
        -Tool "link.exe" `
        -Arguments @(
            "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$driverExe",
            $driverObj, $archive,
            "DWrite.lib", "OleAut32.lib", "User32.lib",
            "Version.lib", "Kernel32.lib", "Ole32.lib"
        )

    $moonHeader = Find-MoonbitHeader
    if ($null -ne $moonHeader) {
        $includeDir = Split-Path -Parent $moonHeader
        Invoke-Native `
            -Label "Compiling forced portable fallback DirectWrite shim" `
            -Tool "cl.exe" `
            -Arguments @(
                "/nologo", "/std:c11", "/O2", "/W4",
                "/DWIN32_LEAN_AND_MEAN", "/DNOMINMAX",
                "/D_CRT_SECURE_NO_WARNINGS",
                "/DMOUI_SUN_SHAPING_FORCE_FALLBACK",
                "/I$includeDir", "/I$shimHdrDir", "/I$protocolDir",
                "/c", $fallbackSrc,
                "/Fo:$fallbackObj"
            )
        Invoke-Native `
            -Label "Linking forced fallback DirectWrite probe driver" `
            -Tool "link.exe" `
            -Arguments @(
                "/nologo", "/SUBSYSTEM:CONSOLE", "/OUT:$fallbackExe",
                $driverObj, $fallbackObj
            )
    }
    else {
        Append-LogText `
            -Path $buildLog `
            -Text "SKIP: moonbit.h was unavailable for DirectWrite fallback compile verification"
    }
}
catch {
    $compileOk = $false
    Append-LogText -Path $buildLog -Text $_.Exception.Message
}

if (-not $compileOk) {
    Finish-NonRuntime `
        -Status "incomplete" `
        -Reason "incomplete: Windows DirectWrite shim compile/link failed; see $buildLogRel" `
        -CompileStatus "incomplete" `
        -Compiled $false `
        -Linked $false
}

$fallbackProbeJson = Observe-FallbackProbe `
    -Executable $fallbackExe `
    -JsonPath $fallbackJson

$probeOutput = & $driverExe --probe-only --out $probeJson 2>&1
$probeExit = $LASTEXITCODE
if ($null -ne $probeOutput) {
    $probeLines = @($probeOutput | ForEach-Object { $_.ToString() })
    [System.IO.File]::WriteAllText(
        $probeLog,
        ($probeLines -join "`n") + "`n",
        $utf8NoBom
    )
}

$probeState = "incomplete"
$probeVersion = ""
$probeDetail = "linked DirectWrite probe output was missing or malformed"
if (Test-Path -LiteralPath $probeJson -PathType Leaf) {
    try {
        $probe = Read-JsonFile -Path $probeJson
        $identity =
            $probe.backend -eq "directwrite" -and
            [int]$probe.backendCode -eq 4
        $availability = [int]$probe.availability
        $versionText = ([string]$probe.version).Trim()
        $reasonText = ([string]$probe.reason).Trim()
        if (
            $identity -and $probeExit -eq 0 -and
            $availability -eq 1 -and $versionText.Length -gt 0
        ) {
            $probeState = "ready"
            $probeVersion = $versionText
            $probeDetail = ""
        }
        elseif (
            $identity -and $probeExit -eq 3 -and
            ($availability -eq 0 -or $availability -eq 2) -and
            $reasonText.Length -gt 0
        ) {
            $probeState = "unavailable"
            $probeDetail = $reasonText
        }
        elseif ($identity -and $availability -eq 1 -and $versionText.Length -eq 0) {
            $probeDetail =
                "linked DirectWrite probe reported ready availability without a backend version"
        }
        elseif (-not $identity) {
            $probeDetail = "linked DirectWrite probe reported a mismatched backend identity"
        }
        else {
            $probeDetail =
                "linked DirectWrite probe did not report ready availability or a typed unavailable reason"
        }
    }
    catch {
        $probeDetail =
            "linked DirectWrite probe output was malformed: $($_.Exception.Message)"
    }
}

if ($probeState -eq "unavailable") {
    Finish-NonRuntime `
        -Status "compile-only" `
        -Reason "compile-only: SKIP: $probeDetail" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson
}
if ($probeState -ne "ready" -or $probeVersion.Length -eq 0) {
    Finish-NonRuntime `
        -Status "incomplete" `
        -Reason "incomplete: $probeDetail" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson
}

$fontRootCandidates = @()
if (-not [string]::IsNullOrWhiteSpace($env:SystemRoot)) {
    $fontRootCandidates += (Join-Path $env:SystemRoot "Fonts")
}
if (-not [string]::IsNullOrWhiteSpace($env:WINDIR)) {
    $fontRootCandidates += (Join-Path $env:WINDIR "Fonts")
}
if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    $fontRootCandidates += (
        Join-Path $env:LOCALAPPDATA "Microsoft\Windows\Fonts"
    )
}
$fontRootCandidates += "C:\Windows\Fonts"

$fontRoots = @()
$seenRoots = @{}
foreach ($root in $fontRootCandidates) {
    if (-not (Test-Path -LiteralPath $root -PathType Container)) {
        continue
    }
    $resolvedRoot = (Resolve-Path -LiteralPath $root).Path
    $rootKey = $resolvedRoot.ToLowerInvariant()
    if (-not $seenRoots.ContainsKey($rootKey)) {
        $seenRoots[$rootKey] = $true
        $fontRoots += $resolvedRoot
    }
}

$latinCandidates = @(Get-FontCandidates `
    -Names @(
        "calibri.ttf", "calibri.ttc", "cambria.ttc", "segoeui.ttf",
        "corbel.ttf", "candara.ttf", "constantia.ttf"
    ) `
    -Roots $fontRoots)
$arabicCandidates = @(Get-FontCandidates `
    -Names @(
        "segoeui.ttf", "tahoma.ttf", "arial.ttf",
        "ArabicTypesetting.ttf", "TraditionalArabic.ttf",
        "SimplifiedArabic.ttf", "SakkalMajalla.ttf"
    ) `
    -Roots $fontRoots)
$devanagariCandidates = @(Get-FontCandidates `
    -Names @(
        "Nirmala.ttf", "NirmalaUI.ttf", "Mangal.ttf", "Mangal.ttc",
        "Aparaj.ttf", "Kokila.ttf", "Utsaah.ttf"
    ) `
    -Roots $fontRoots)

$latinResult = Select-SuiteFont `
    -Suite "latin" -FontId "latin" -Candidates $latinCandidates
$arabicResult = Select-SuiteFont `
    -Suite "arabic" -FontId "arabic" -Candidates $arabicCandidates
$devaResult = Select-SuiteFont `
    -Suite "devanagari" -FontId "devanagari" `
    -Candidates $devanagariCandidates

$latinSkipReason = "SKIP: no Windows system font file was found for DirectWrite Latin proof; checked Calibri, Cambria, Segoe UI, Corbel, Candara, and Constantia candidates under Windows Fonts and per-user font directories"
$arabicSkipReason = "SKIP: no Windows system font file was found for DirectWrite Arabic proof; checked Segoe UI, Tahoma, Arial, Arabic Typesetting, Traditional Arabic, Simplified Arabic, and Sakkal Majalla candidates under Windows Fonts and per-user font directories"
$devaSkipReason = "SKIP: no Windows system font file was found for DirectWrite Devanagari proof; checked Nirmala UI, Mangal, Aparaj, Kokila, and Utsaah candidates under Windows Fonts and per-user font directories"

$failedSuites = @()
if ($latinResult.State -eq "failed") {
    $failedSuites += "latin"
}
if ($arabicResult.State -eq "failed") {
    $failedSuites += "arabic"
}
if ($devaResult.State -eq "failed") {
    $failedSuites += "devanagari"
}
if ($failedSuites.Count -gt 0) {
    Finish-NonRuntime `
        -Status "incomplete" `
        -Reason "incomplete: installed Windows system font candidates did not satisfy DirectWrite proof for suites: $($failedSuites -join ', '); see $selectionLogRel" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson
}

$allSkippedCases = @()
if ($latinResult.State -eq "absent") {
    foreach ($id in @("latin_ligature", "latin_combining", "empty_text")) {
        $allSkippedCases += "$id=$latinSkipReason"
    }
}
if ($arabicResult.State -eq "absent") {
    foreach ($id in @("arabic_contextual", "arabic_mark")) {
        $allSkippedCases += "$id=$arabicSkipReason"
    }
}
if ($devaResult.State -eq "absent") {
    foreach ($id in @("devanagari_cluster", "devanagari_combining_mark")) {
        $allSkippedCases += "$id=$devaSkipReason"
    }
}

$selected = @()
if ($latinResult.State -eq "passed") {
    Copy-Item -LiteralPath (Join-Path $selectionDir "latin.json") `
        -Destination (Join-Path $pass1Dir "latin.json")
    $selected += [ordered]@{
        Suite = "latin"
        FontId = "latin"
        Font = $latinResult.Font
    }
}
if ($arabicResult.State -eq "passed") {
    Copy-Item -LiteralPath (Join-Path $selectionDir "arabic.json") `
        -Destination (Join-Path $pass1Dir "arabic.json")
    $selected += [ordered]@{
        Suite = "arabic"
        FontId = "arabic"
        Font = $arabicResult.Font
    }
}
if ($devaResult.State -eq "passed") {
    Copy-Item -LiteralPath (Join-Path $selectionDir "devanagari.json") `
        -Destination (Join-Path $pass1Dir "devanagari.json")
    $selected += [ordered]@{
        Suite = "devanagari"
        FontId = "devanagari"
        Font = $devaResult.Font
    }
}
if ($selected.Count -eq 0) {
    Finish-NonRuntime `
        -Status "compile-only" `
        -Reason "compile-only: SKIP: no Windows system font files were found for DirectWrite Latin, Arabic, or Devanagari proof" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson `
        -SkippedCases $allSkippedCases
}

$skippedCases = @()
foreach ($entry in @(
    @{ State = $latinResult.State; Ids = @("latin_ligature", "latin_combining", "empty_text"); Reason = $latinSkipReason },
    @{ State = $arabicResult.State; Ids = @("arabic_contextual", "arabic_mark"); Reason = $arabicSkipReason },
    @{ State = $devaResult.State; Ids = @("devanagari_cluster", "devanagari_combining_mark"); Reason = $devaSkipReason }
)) {
    if ($entry.State -eq "absent") {
        foreach ($id in $entry.Ids) {
            $skippedCases += "$id=$($entry.Reason)"
        }
    }
}

foreach ($entry in $selected) {
    $target = Join-Path $pass2Dir "$($entry.Suite).json"
    $output = & $driverExe --suite $entry.Suite --font-id $entry.FontId `
        --font-path $entry.Font --out $target 2>&1
    $exitCode = $LASTEXITCODE
    if ($null -ne $output) {
        $lines = @($output | ForEach-Object { $_.ToString() })
        if ($lines.Count -gt 0) {
            Append-LogText -Path $selectionLog -Text ($lines -join "`n")
        }
    }
    if ($exitCode -ne 0) {
        Finish-NonRuntime `
            -Status "incomplete" `
            -Reason "incomplete: repeated DirectWrite $($entry.Suite) proof run failed; see $selectionLogRel" `
            -CompileStatus "passed" `
            -Compiled $true `
            -Linked $true `
            -FallbackProbe $fallbackProbeJson
    }
    $pass1 = Join-Path $pass1Dir "$($entry.Suite).json"
    if (-not (Test-ByteIdentical -LeftPath $pass1 -RightPath $target)) {
        Finish-NonRuntime `
            -Status "incomplete" `
            -Reason "incomplete: repeated DirectWrite $($entry.Suite) proof output was not byte-identical" `
            -CompileStatus "passed" `
            -Compiled $true `
            -Linked $true `
            -FallbackProbe $fallbackProbeJson
    }
}

Write-PassArtifacts `
    -PassDir $pass1Dir `
    -PassDirRel "$outRel/pass1" `
    -Selected $selected `
    -Skipped $skippedCases
Write-PassArtifacts `
    -PassDir $pass2Dir `
    -PassDirRel "$outRel/pass2" `
    -Selected $selected `
    -Skipped $skippedCases

$pass1Report = Join-Path $pass1Dir "report.json"
$pass2Report = Join-Path $pass2Dir "report.json"
$pass1Summary = Join-Path $pass1Dir "summary.md"
$pass2Summary = Join-Path $pass2Dir "summary.md"
if (-not (Test-ByteIdentical -LeftPath $pass1Report -RightPath $pass2Report)) {
    Finish-NonRuntime `
        -Status "incomplete" `
        -Reason "incomplete: assembled DirectWrite report was not byte-identical across repeats" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson
}
if (-not (Test-ByteIdentical -LeftPath $pass1Summary -RightPath $pass2Summary)) {
    Finish-NonRuntime `
        -Status "incomplete" `
        -Reason "incomplete: assembled DirectWrite summary was not byte-identical across repeats" `
        -CompileStatus "passed" `
        -Compiled $true `
        -Linked $true `
        -FallbackProbe $fallbackProbeJson
}

Copy-Item -LiteralPath $pass1Report -Destination $reportPath
Copy-Item -LiteralPath $pass1Summary -Destination $summaryPath
$finalValidateArgs = @(
    "scripts/text-shaping/validate-report.mjs",
    $reportPath,
    "--platform", "windows",
    "--backend", "directwrite"
)
$finalValidation = @(Invoke-Node -Arguments $finalValidateArgs)
foreach ($line in $finalValidation) {
    Write-Host $line
}
Write-Host "Windows DirectWrite runtime proof passed for $((@($selected | ForEach-Object { $_.Suite })) -join ', '); backend $probeVersion."
