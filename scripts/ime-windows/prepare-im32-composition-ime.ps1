[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repoRoot

$artifactDir = Join-Path $repoRoot "artifacts\ime-windows"
New-Item -ItemType Directory -Path $artifactDir -Force | Out-Null
$logPath = Join-Path $artifactDir "ime-preparation.log"
$utf8 = New-Object System.Text.UTF8Encoding($false)

$profileKey =
    "HKLM:\SOFTWARE\Microsoft\CTF\TIP\{03B5835F-F03C-411B-9CE2-AA23E1171E36}\LanguageProfile\0x00000411\{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}"
$imeTip = "0411:{03B5835F-F03C-411B-9CE2-AA23E1171E36}{A76C93D9-5523-4E90-AAFA-4DB112F9AC76}"
$capabilityTimeoutSeconds = 120

[System.IO.File]::WriteAllText($logPath, "", $utf8)

function Write-ProgressLine {
    param([string]$Message)
    $line = "[$((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))] $Message"
    Write-Host $line
    [System.IO.File]::AppendAllText($logPath, $line + "`n", $utf8)
}

function Test-JaProfileKey {
    return Test-Path -LiteralPath $profileKey
}

function Get-JaCapabilitySnapshot {
    return @(Get-WindowsCapability -Online -ErrorAction Stop |
        Where-Object { $_.Name -match 'ja-JP' })
}

function Format-Capabilities {
    param([object[]]$Capabilities)
    if ($Capabilities.Count -eq 0) {
        return "none"
    }
    $parts = @()
    foreach ($capability in $Capabilities) {
        $parts += "$($capability.Name)=$($capability.State)"
    }
    return ($parts -join "; ")
}

function Install-CapabilityBounded {
    param(
        [string]$CapabilityName,
        [int]$TimeoutSeconds
    )
    $job = Start-Job -ScriptBlock {
        param([string]$Name)
        Add-WindowsCapability -Online -Name $Name |
            Select-Object Name, State, RestartNeeded
    } -ArgumentList $CapabilityName
    try {
        if (Wait-Job -Job $job -Timeout $TimeoutSeconds) {
            $output = @(Receive-Job -Job $job 2>&1)
            $detail = @($output | ForEach-Object {
                (($_ | Out-String).Trim() -replace "\s+", " ")
            }) -join "; "
            if ([string]::IsNullOrWhiteSpace($detail)) {
                $detail = "job state $($job.State), no result output"
            }
            Write-ProgressLine "$CapabilityName completed: $detail"
        } else {
            Write-ProgressLine "$CapabilityName timed out after $TimeoutSeconds s"
            Stop-Job -Job $job -ErrorAction SilentlyContinue
        }
    }
    catch {
        Write-ProgressLine "$CapabilityName failed: $($_.Exception.Message)"
    }
    finally {
        Remove-Job -Job $job -Force -ErrorAction SilentlyContinue
    }
}

try {
    $os = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction SilentlyContinue
    $powerShellVersion = $PSVersionTable.PSVersion.ToString()
    $powerShellEdition = $PSVersionTable.PSEdition
    Write-ProgressLine "host: $($os.Caption) $($os.Version); UI language $((Get-UICulture).Name); PowerShell $powerShellVersion ($powerShellEdition)"

    $windowsUpdate = Get-Service -Name wuauserv -ErrorAction SilentlyContinue
    if ($windowsUpdate) {
        Write-ProgressLine "Windows Update service: $($windowsUpdate.Status), start type $($windowsUpdate.StartType)"
        try {
            if ($windowsUpdate.StartType -eq "Disabled") {
                Set-Service -Name wuauserv -StartupType Manual
            }
            if ($windowsUpdate.Status -ne "Running") {
                Start-Service -Name wuauserv -ErrorAction SilentlyContinue
            }
        }
        catch {
            Write-ProgressLine "Windows Update service setup failed: $($_.Exception.Message)"
        }
    }

    $capabilities = @()
    try {
        $capabilities = @(Get-JaCapabilitySnapshot)
        Write-ProgressLine ("ja-JP capabilities before install: " + (Format-Capabilities $capabilities))
    }
    catch {
        Write-ProgressLine "Get-WindowsCapability failed: $($_.Exception.Message)"
    }

    $installTargets = @($capabilities | Where-Object {
        $_.Name -match '^Language\.(Basic|Typing).*ja-JP' -and $_.State -ne "Installed"
    })
    if ($installTargets.Count -eq 0) {
        Write-ProgressLine "no installable ja-JP Basic/Typing capability was reported"
    }
    foreach ($capability in $installTargets) {
        Write-ProgressLine "installing $($capability.Name) with $capabilityTimeoutSeconds s timeout"
        Install-CapabilityBounded -CapabilityName $capability.Name `
            -TimeoutSeconds $capabilityTimeoutSeconds
    }
    if ($installTargets.Count -gt 0) {
        try {
            $capabilitiesAfter = @(Get-JaCapabilitySnapshot)
            Write-ProgressLine ("ja-JP capabilities after install: " + (Format-Capabilities $capabilitiesAfter))
        }
        catch {
            Write-ProgressLine "Get-WindowsCapability after install failed: $($_.Exception.Message)"
        }
    }

    $profileKeyPresent = Test-JaProfileKey
    Write-ProgressLine "Microsoft Japanese IME TSF profile registry key present: $profileKeyPresent"
    if ($profileKeyPresent) {
        try {
            $languages = Get-WinUserLanguageList
            $beforeSummary = (@($languages) | ForEach-Object {
                $_.LanguageTag + "[" + ($_.InputMethodTips -join ", ") + "]"
            }) -join "; "
            Write-ProgressLine "user languages before: $beforeSummary"

            if (-not ($languages | Where-Object { $_.LanguageTag -eq "ja-JP" })) {
                $languages.Add("ja-JP")
            }
            $japanese = $languages |
                Where-Object { $_.LanguageTag -eq "ja-JP" } |
                Select-Object -First 1
            if ($null -ne $japanese -and
                -not ($japanese.InputMethodTips -contains $imeTip)) {
                $japanese.InputMethodTips.Add($imeTip)
            }
            Set-WinUserLanguageList -LanguageList $languages -Force
            $afterSummary = (@(Get-WinUserLanguageList) | ForEach-Object {
                $_.LanguageTag + "[" + ($_.InputMethodTips -join ", ") + "]"
            }) -join "; "
            Write-ProgressLine "user languages after: $afterSummary"
        }
        catch {
            Write-ProgressLine "user language list update failed: $($_.Exception.Message)"
        }
    } else {
        Write-ProgressLine "prerequisite unavailable: Microsoft Japanese IME TSF profile registry key is absent after preparation attempt"
    }

    Write-ProgressLine "preparation finished; the native probe still verifies layout 00000411, real IME presence, and composition capability before round trip"
    exit 0
}
catch {
    Write-ProgressLine "preparation ended without prerequisite readiness: $($_.Exception.Message)"
    exit 0
}
