# Serves the mockup folder at http://localhost:8765/ (Windows PowerShell 5.1, no installs needed).
param([int]$Port = 8765)
$root = $PSScriptRoot
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css'; '.png'='image/png'; '.jpg'='image/jpeg'; '.svg'='image/svg+xml'; '.json'='application/json' }
$l = New-Object Net.HttpListener
$l.Prefixes.Add("http://localhost:$Port/")
$l.Start()
Write-Host "Mockup at http://localhost:$Port/  (Ctrl+C to stop)"
try {
  while ($l.IsListening) {
    $c = $l.GetContext()
    try {
      $rel = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
      if (-not $rel) { $rel = 'home.html' }
      $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
      if ($path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path $path -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($path)
        $ct = $types[[IO.Path]::GetExtension($path).ToLower()]; if (-not $ct) { $ct = 'application/octet-stream' }
        $c.Response.ContentType = $ct
        $c.Response.Headers.Add('Cache-Control', 'no-cache')
        $c.Response.ContentLength64 = $bytes.Length
        if ($c.Request.HttpMethod -ne 'HEAD') { $c.Response.OutputStream.Write($bytes, 0, $bytes.Length) }
      } else { $c.Response.StatusCode = 404 }
    } catch { Write-Host "Request failed: $_" }
    try { $c.Response.Close() } catch {}
  }
} finally { $l.Stop() }
