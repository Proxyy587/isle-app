# Installs or updates Isle on Windows. In PowerShell:   irm https://www.isleapp.site/install.ps1 | iex
# It takes the newest release from github.com/Proxyy587/isle-app. No administrator rights. Set $env:ISLE_NO_COUNT=1 to stay out of the download count.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'   # the progress bar makes downloads many times slower
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

  $feed = 'https://github.com/Proxyy587/isle-app/releases/latest/download/latest.json'
  $raw = (Invoke-WebRequest $feed -UseBasicParsing).Content
  if ($raw -is [byte[]]) { $raw = [Text.Encoding]::UTF8.GetString($raw) }
  $url = ($raw | ConvertFrom-Json).platforms.'windows-x86_64-nsis'.url
  if (-not $url) { throw 'The newest release has no Windows build yet. Try again in a few minutes.' }

  $setup = Join-Path $env:TEMP 'Isle-setup.exe'
  Write-Host '  Downloading Isle...'
  Invoke-WebRequest $url -OutFile $setup -UseBasicParsing
  Write-Host '  Installing...'
  $p = Start-Process $setup -ArgumentList '/S' -Wait -PassThru
  if ($p.ExitCode -ne 0) { throw "The installer stopped with code $($p.ExitCode)." }
  Remove-Item $setup -ErrorAction SilentlyContinue

  if (-not $env:ISLE_NO_COUNT) {
    try { Invoke-WebRequest 'https://stats.isleapp.site/dl/win' -UserAgent 'isle-installer/1 (Windows NT)' -MaximumRedirection 0 -UseBasicParsing -TimeoutSec 5 | Out-Null } catch {}
  }
  $exe = Join-Path $env:LOCALAPPDATA 'Isle\isle.exe'
  if (-not (Test-Path $exe)) { Write-Host '  Installed. Open Isle from the Start menu.'; return }
  if (-not $env:ISLE_NO_OPEN) { Start-Process $exe }
  Write-Host '  Installed. Move the pointer to the top centre of your screen.'
}
