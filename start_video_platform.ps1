$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

function Test-PortFree {
  param([int]$Port)
  $listener = $null
  try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    $listener.Start()
    return $true
  } catch {
    return $false
  } finally {
    if ($listener) {
      $listener.Stop()
    }
  }
}

$port = 8787
while (-not (Test-PortFree -Port $port)) {
  $port += 1
}

$env:PORT = [string]$port
$url = "http://localhost:$port"
Write-Host "Starting video workflow platform..."
Write-Host "Open: $url"
Start-Process $url
npm run workflow:app
