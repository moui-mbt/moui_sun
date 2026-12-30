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

function Test-JaProfile {
    return Test-Path -LiteralPath $profileKey
}

function Install-CapabilityBounded {
    param(
        [string]$CapabilityName,
        [int]$TimeoutSeconds
    )
    $job = Start-Job -ScriptBlock {
        param([string]$Name)
        Add-WindowsCapability -Online -Name $Name | Format-List
    } -ArgumentList $CapabilityName
    try {
        if (Wait-Job -Job $job -Timeout $TimeoutSeconds) {
            $output = Receive-Job -Job $job 2>&1
            foreach ($entry in $output) {
                Write-ProgressLine ("  " + (($entry | Out-String).Trim()))
            }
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
    Write-ProgressLine "host: $($os.Caption) $($os.Version); UI language $((Get-UICulture).Name)"

    if (Test-JaProfile) {
        Write-ProgressLine "Microsoft Japanese IME TSF profile is already registered"
    } else {
        Write-ProgressLine "Microsoft Japanese IME TSF profile is not registered; attempting bounded ja-JP typing FOD install"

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

        $capabilities = @(Get-WindowsCapability -Online -ErrorAction SilentlyContinue |
            Where-Object { $_.Name -match 'ja-JP' })
        if ($capabilities.Count -eq 0) {
            Write-ProgressLine "Get-WindowsCapability reported no ja-JP capabilities"
        } else {
            foreach ($capability in $capabilities) {
                Write-ProgressLine "capability $($capability.Name): $($capability.State)"
            }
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

        if (Test-JaProfile) {
            Write-ProgressLine "Microsoft Japanese IME typing FOD installed and TSF profile registered"
        } else {
            Write-ProgressLine "prerequisite unavailable: Microsoft Japanese IME TSF profile is not registered"
        }
    }

    if (Test-JaProfile) {
        $languages = Get-WinUserLanguageList
        if (-not ($languages | Where-Object { $_.LanguageTag -eq "ja-JP" })) {
            $languages.Add("ja-JP")
        }
        $japanese = $languages |
            Where-Object { $_.LanguageTag -like "ja*" } |
            Select-Object -First 1
        if ($null -ne $japanese -and
            $japanese.InputMethodTips -notcontains $imeTip) {
            $japanese.InputMethodTips.Add($imeTip)
        }
        Set-WinUserLanguageList $languages -Force
        Write-ProgressLine "user languages: $(((Get-WinUserLanguageList) | ForEach-Object { $_.LanguageTag + ' [' + ($_.InputMethodTips -join ', ') + ']' }) -join '; ')"
    }

    if (Test-JaProfile) {
        Write-ProgressLine "Microsoft Japanese IME prerequisite is ready for API-only IMM32 composition round trip"
    } else {
        Write-ProgressLine "prerequisite unavailable: Microsoft Japanese IME TSF profile is absent after preparation attempt"
    }
    exit 0
}
catch {
    Write-ProgressLine "preparation ended without prerequisite readiness: $($_.Exception.Message)"
    exit 0
}
