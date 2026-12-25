# Installs the unpacked Store package on this computer, starts it from the Start menu's list, and removes it.
# It needs an administrator, who may switch on developer mode. Made for the build server.
$ErrorActionPreference = "Stop"
$package = Get-ChildItem release/*.appx | Select-Object -First 1
$makeappx = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\10.*\x64\makeappx.exe" | Sort-Object FullName | Select-Object -Last 1
$folder = Join-Path $env:RUNNER_TEMP "store-package"
& $makeappx.FullName unpack /p $package.FullName /d $folder /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw "The package could not be opened" }

[xml]$manifest = Get-Content (Join-Path $folder "AppxManifest.xml")
$identity = $manifest.Package.Identity
Write-Host "$($identity.Name) $($identity.Version) by $($identity.Publisher)"
if (-not $identity.Version.EndsWith(".0")) { throw "The Store keeps the fourth number of the version for itself, so it must be 0" }

$unlock = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock"
New-Item $unlock -Force | Out-Null
Set-ItemProperty $unlock -Name AllowDevelopmentWithoutDevLicense -Value 1 -Type DWord
Add-AppxPackage -Register (Join-Path $folder "AppxManifest.xml")
$installed = Get-AppxPackage -Name $identity.Name
if (-not $installed) { throw "Windows does not list the package as installed" }

Start-Process "shell:AppsFolder\$($installed.PackageFamilyName)!ZemenStock"
$window = $null
foreach ($try in 1..60) {
  Start-Sleep 1
  $window = Get-Process "Zemen Stock" -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($window) { break }
}
if (-not $window) { throw "The app did not open a window" }
Start-Sleep 5
$window.Refresh()
if ($window.HasExited) { throw "The app closed by itself" }
if ($window.MainWindowTitle -ne "Zemen Stock") { throw "The app shows '$($window.MainWindowTitle)'" }
if (-not $window.Path.StartsWith($folder)) { throw "Another copy of the app was started: $($window.Path)" }
Write-Host "Started, and still open"

$window.CloseMainWindow() | Out-Null
Start-Sleep 3
Remove-AppxPackage $installed.PackageFullName
if (Get-AppxPackage -Name $identity.Name) { throw "The package is still installed" }
Write-Host "Removed"
