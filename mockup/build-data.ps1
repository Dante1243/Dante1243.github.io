# Reads the plugin repos in D:\Marketplace and writes mockup\data.js and mockup\img\.
# First draft of the site's sync script (see PLAN.md, "Content pipeline"). Windows PowerShell 5.1.
# Usage: powershell -ExecutionPolicy Bypass -File mockup\build-data.ps1 [-Force]
param([switch]$Force)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$Root   = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)   # D:\Marketplace
$Out    = $PSScriptRoot
$ImgDir = Join-Path $Out 'img'

# Site-only facts that the repos don't hold. Order = order on the site.
$Plugins = @(
  @{ slug='replicated-ism';           repo='ReplicatedISM';              cats=@('Multiplayer');                status='live';    rel=@('replication-debugger','precise-net-clock') }
  @{ slug='crash-inspector';          repo='CrashInspector';             cats=@('Debugging');                  status='live';    rel=@('save-game-inspector','blueprint-status-scanner') }
  @{ slug='team-git';                 repo='TeamGit';                    cats=@('Editor');                     status='live';    rel=@('bulk-asset-actions','blueprint-status-scanner') }
  @{ slug='replication-debugger';     repo='ReplicationDebugger';        cats=@('Multiplayer','Debugging');    status='live';    rel=@('replicated-ism','online-session-doctor') }
  @{ slug='precise-net-clock';        repo='PreciseNetClock';            cats=@('Multiplayer');                status='live';    rel=@('replication-debugger','replicated-ism') }
  @{ slug='online-session-doctor';    repo='OnlineSessionDoctor';        cats=@('Multiplayer','Debugging');    status='live';    rel=@('replication-debugger','precise-net-clock') }
  @{ slug='save-game-inspector';      repo='SaveGameInspector';          cats=@('Debugging');                  status='live';    rel=@('crash-inspector','blueprint-status-scanner') }
  @{ slug='level-heatmap';            repo='LevelHeatmap';               cats=@('Performance');                status='live';    rel=@('bulk-asset-actions','replication-debugger') }
  @{ slug='blueprint-status-scanner'; repo='BlueprintErrorScanner';      cats=@('Debugging','Editor');         status='live';    rel=@('crash-inspector','bulk-asset-actions'); color='#2F8CFF' }
  @{ slug='bulk-asset-actions';       repo='UltimateAssetActionLibrary'; cats=@('Editor');                     status='live';    rel=@('team-git','blueprint-status-scanner'); color='#FF7A00' }
  @{ slug='streaming-preloader';      repo='StreamingPreloader';         cats=@('World Partition');            status='pending'; rel=@('level-heatmap','precise-net-clock') }
)
$Soon = @('BuildErrorDoctor','EditorStartupDoctor','ReplayInspector','WPInspector')

function Read-Text($p) { [IO.File]::ReadAllText($p, [Text.Encoding]::UTF8) }
function First-Existing([string[]]$paths) { foreach ($p in $paths) { if (Test-Path $p) { return $p } }; return $null }
function Slugify($s) { ($s.ToLower() -replace '&', 'and' -replace '[^a-z0-9]+', '-').Trim('-') }
function Md-Inline($s) {
  $s = [Net.WebUtility]::HtmlEncode($s.Trim())
  $s = [regex]::Replace($s, '`([^`]+)`', '<code>$1</code>')
  $s = [regex]::Replace($s, '\*\*(.+?)\*\*', '<b>$1</b>')
  $s = [regex]::Replace($s, '\[([^\]]+)\]\((https?://[^)]+)\)', '<a href="$2">$1</a>')
  $s
}

function Get-Uplugin($repo) {
  $files = Get-ChildItem (Join-Path $Root "$repo\HostProject\Plugins") -Recurse -Filter *.uplugin -ErrorAction SilentlyContinue |
           Where-Object { $_.FullName -notmatch '\\(Intermediate|Binaries|Saved)\\' }
  $best = $null
  foreach ($f in $files) {
    $j = Read-Text $f.FullName | ConvertFrom-Json
    if ($f.BaseName -eq $repo) { return $j }
    if (-not $best -and $j.FabURL) { $best = $j }
  }
  if ($best) { return $best }
  if ($files) { return (Read-Text $files[0].FullName | ConvertFrom-Json) }
  $null
}

# Split a Listing.md into "## " sections.
function Get-MdSections($text) {
  $map = [ordered]@{}; $cur = $null
  foreach ($line in ($text -split "`r?`n")) {
    if ($line -match '^## (.+)$') { $cur = $Matches[1].Trim(); $map[$cur] = New-Object Collections.ArrayList; continue }
    if ($cur) { [void]$map[$cur].Add($line) }
  }
  $map
}
function Find-Section($map, $prefix) { foreach ($k in $map.Keys) { if ($k -like "$prefix*") { return ,$map[$k] } }; return ,@() }

# Turn markdown lines into blocks: p (paragraph) and ul (list of strings).
function Get-Blocks($lines) {
  $blocks = New-Object Collections.ArrayList; $para = $null; $list = $null; $prevBlank = $true
  foreach ($raw in $lines) {
    $line = $raw.TrimEnd()
    if ($line -eq '') { if ($para) { [void]$blocks.Add(@{t='p'; s=$para}); $para = $null }; $prevBlank = $true; continue }
    if ($line -match '^- (.*)$') {
      if ($para) { [void]$blocks.Add(@{t='p'; s=$para}); $para = $null }
      if (-not $list -or $prevBlank) { $list = @{t='ul'; items=(New-Object Collections.ArrayList)}; [void]$blocks.Add($list) }
      [void]$list.items.Add($Matches[1]); $prevBlank = $false; continue
    }
    if ($line -match '^\s+- (.*)$' -and $list) { $list.items[$list.items.Count-1] += '; ' + $Matches[1]; continue }
    if ($list -and -not $prevBlank -and -not $para -and $line -notmatch '^\*\*') { $list.items[$list.items.Count-1] += ' ' + $line.Trim(); continue }
    $list = $null
    if ($para) { $para += ' ' + $line.Trim() } else { $para = $line.Trim() }
    $prevBlank = $false
  }
  if ($para) { [void]$blocks.Add(@{t='p'; s=$para}) }
  $blocks
}

function Split-Feature($item) {
  if ($item -match '^\*\*(.+?)\*\*\s*(.*)$') {
    $title = $Matches[1].Trim().TrimEnd(':'); $rest = $Matches[2].Trim()
    $rest = $rest -replace '^[-:\u2013\u2014]\s*', ''
    if ($rest.StartsWith(',')) { $rest = $rest.Substring(1).Trim() }
    if ($rest -cmatch '^[a-z]') { $rest = $rest.Substring(0,1).ToUpper() + $rest.Substring(1) }
    return [ordered]@{ h = [Net.WebUtility]::HtmlEncode($title); p = (Md-Inline $rest) }
  }
  [ordered]@{ h = ''; p = (Md-Inline $item) }
}

function Get-Listing($path) {
  $map = Get-MdSections (Read-Text $path)
  $title = ((Find-Section $map 'Title') | Where-Object { $_.Trim() } | Select-Object -First 1) -replace '\*\*', ''
  $short = ((Find-Section $map 'Short description') | Where-Object { $_.Trim() }) -join ' '
  $blocks = Get-Blocks (Find-Section $map 'Description')
  $intro = New-Object Collections.ArrayList; $features = New-Object Collections.ArrayList
  $groups = New-Object Collections.ArrayList; $setup = ''; $pendingHead = $null
  foreach ($b in $blocks) {
    if ($b.t -eq 'p') {
      if ($b.s -match '^\*\*[^*]+\*\*$') { $pendingHead = $b.s -replace '\*\*', ''; continue }
      if ($b.s -match '^\*\*[^*]*(set ?up|setup)[^*]*\*\*' -or $b.s -match '^\*\*Enable the plugin') { $setup = Md-Inline $b.s; continue }
      [void]$intro.Add((Md-Inline $b.s)); continue
    }
    if ($pendingHead) {
      [void]$groups.Add([ordered]@{ h = [Net.WebUtility]::HtmlEncode($pendingHead); items = @($b.items | ForEach-Object { Md-Inline $_ }) })
      $pendingHead = $null
    } else {
      foreach ($i in $b.items) { [void]$features.Add((Split-Feature $i)) }
    }
  }
  # Technical information: top-level "- Key: value" lines, minus the ones the site shows elsewhere.
  $tech = New-Object Collections.ArrayList
  foreach ($l in (Find-Section $map 'Technical')) {
    if ($l -match '^- ([^:]+):\s*(.+)$') {
      $k = $Matches[1].Trim(); $v = $Matches[2].Trim()
      if ($k -match '^(Features|Documentation|Support|Example project)$') { continue }
      $v = $v -replace '\s*\((one zip|Decided)[^)]*\)', ''
      [void]$tech.Add(@([Net.WebUtility]::HtmlEncode($k), (Md-Inline $v)))
    }
  }
  # FAQ: **Question** line, then answer lines.
  $faq = New-Object Collections.ArrayList; $q = $null; $a = ''
  foreach ($l in (Find-Section $map 'FAQ')) {
    if ($l -match '^\*\*(.+)\*\*\s*$') { if ($q) { [void]$faq.Add(@($q, (Md-Inline $a))) }; $q = [Net.WebUtility]::HtmlEncode($Matches[1]); $a = ''; continue }
    if ($q -and $l.Trim()) { $a += ' ' + $l.Trim() }
  }
  if ($q) { [void]$faq.Add(@($q, (Md-Inline $a))) }
  [ordered]@{ storeTitle = $title.Trim(); short = $short.Trim(); intro = @($intro); features = @($features); groups = @($groups); setup = $setup; tech = @($tech); faq = @($faq) }
}

function Get-Guide($path) {
  $html = Read-Text $path
  $body = [regex]::Match($html, '(?s)<body[^>]*>(.*)</body>').Groups[1].Value
  $body = [regex]::Replace($body, '(?s)<!--.*?-->', '')
  $parts = [regex]::Split($body, '(?=<h2[^>]*>)')
  $intro = $parts[0]
  $intro = [regex]::Replace($intro, '(?s)<h1[^>]*>.*?</h1>', '')
  $intro = [regex]::Replace($intro, '(?s)<p class="muted">.*?</p>', '').Trim()
  $secs = New-Object Collections.ArrayList; $log = New-Object Collections.ArrayList
  foreach ($p in $parts[1..($parts.Count-1)]) {
    $m = [regex]::Match($p, '(?s)^<h2[^>]*>(.*?)</h2>(.*)$')
    if (-not $m.Success) { continue }
    $t = [Net.WebUtility]::HtmlDecode(($m.Groups[1].Value -replace '<[^>]+>', '')).Trim() -replace '^\d+\.\s*', ''
    if ($t -eq 'Contents') { continue }
    $content = $m.Groups[2].Value.Trim()
    if ($t -eq 'Changelog') {
      foreach ($v in [regex]::Matches($content, '(?s)<h3[^>]*>(.*?)</h3>(.*?)(?=<h3|$)')) {
        $ver = ($v.Groups[1].Value -replace '<[^>]+>', '').Trim() -replace '^v', '' -replace '\s*\(.*$', ''
        [void]$log.Add(@($ver, $v.Groups[2].Value.Trim()))
      }
    }
    [void]$secs.Add([ordered]@{ id = (Slugify $t); t = [Net.WebUtility]::HtmlEncode($t); html = $content })
  }
  [ordered]@{ intro = $intro; secs = @($secs); log = @($log) }
}

$jpeg = [Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
function Save-Image($src, $dst, [int]$w, [switch]$Png) {
  if (-not $Force -and (Test-Path $dst) -and (Get-Item $dst).LastWriteTime -ge (Get-Item $src).LastWriteTime) { return }
  $img = [Drawing.Image]::FromFile($src)
  try {
    $h = [int][Math]::Round($img.Height * $w / $img.Width)
    $bmp = New-Object Drawing.Bitmap $w, $h
    $g = [Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = 'HighQualityBicubic'; $g.SmoothingMode = 'HighQuality'; $g.PixelOffsetMode = 'HighQuality'; $g.CompositingQuality = 'HighQuality'
    $g.DrawImage($img, 0, 0, $w, $h); $g.Dispose()
    if ($Png) { $bmp.Save($dst, [Drawing.Imaging.ImageFormat]::Png) }
    else {
      $ep = New-Object Drawing.Imaging.EncoderParameters 1
      $ep.Param[0] = New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality), ([long]84)
      $bmp.Save($dst, $jpeg, $ep)
    }
    $bmp.Dispose()
  } finally { $img.Dispose() }
}

$result = New-Object Collections.ArrayList
$warn = New-Object Collections.ArrayList
foreach ($cfg in $Plugins) {
  $repo = Join-Path $Root $cfg.repo
  $up = Get-Uplugin $cfg.repo
  $lj = First-Existing @("$repo\Docs\Fab\listing.json", "$repo\Docs\listing.json")
  $lj = if ($lj) { Read-Text $lj | ConvertFrom-Json } else { $null }
  $lm = First-Existing @("$repo\Docs\Fab\Listing.md", "$repo\Docs\Listing.md", "$repo\Docs\FabListing.md")
  $ug = First-Existing @("$repo\Docs\Fab\UserGuide.html", "$repo\Docs\UserGuide.html")
  $media = First-Existing @("$repo\Docs\Fab\Media", "$repo\Docs\Media")
  $capPath = if ($media) { First-Existing @("$media\captions.json") } else { $null }
  if (-not $lj) { [void]$warn.Add("$($cfg.repo): no listing.json (engine versions and platforms read from Listing.md)") }

  $listing = Get-Listing $lm
  $guide = Get-Guide $ug
  $fabId = ([regex]::Match([string]$up.FabURL, '[0-9a-f]{8}-[0-9a-f-]{27}')).Value

  $techMap = @{}; foreach ($t in $listing.tech) { $techMap[$t[0]] = $t[1] }
  $engines = if ($lj -and $lj.plugin.engineVersions) { @($lj.plugin.engineVersions) } else {
    @([regex]::Matches([string]$techMap['Supported engine versions'], '5\.\d') | ForEach-Object { $_.Value }) }
  $plats = if ($lj -and $lj.plugin.platforms) { @($lj.plugin.platforms) } else {
    $d = [string]$techMap['Supported development platforms']; $x = @()
    if ($d -match 'Win') { $x += 'Win64' }; if ($d -match 'Mac') { $x += 'Mac' }; if ($d -match 'Linux') { $x += 'Linux' }; $x }
  $kind = if ($lj -and $lj.plugin.kind) { $lj.plugin.kind } else {
    $types = @($up.Modules | ForEach-Object { $_.Type }); if ($types -match 'Runtime') { if ($types -match 'Editor') { 'both' } else { 'runtime' } } else { 'editor' } }
  $color = if ($cfg.color) { $cfg.color } elseif ($lj) { $lj.colors.primary } else { '#5B8CFF' }
  $pitch = if ($lj -and $lj.plugin.pitch) { $lj.plugin.pitch } else { $listing.short }

  # Images
  $dir = Join-Path $ImgDir $cfg.slug; New-Item -ItemType Directory -Force $dir | Out-Null
  $outDir = "$media\out"
  $caps = @{}; if ($capPath) { foreach ($c in (Read-Text $capPath | ConvertFrom-Json)) { $caps[$c.file] = $c } }
  Save-Image "$outDir\Thumbnail.png" "$dir\thumb.jpg" 960
  Save-Image "$outDir\Icon1024.png" "$dir\icon.png" 128 -Png
  $gal = New-Object Collections.ArrayList
  foreach ($f in (Get-ChildItem $outDir -Filter '*.png' | Where-Object { $_.Name -match '^\d\d_' } | Sort-Object Name)) {
    $name = [IO.Path]::GetFileNameWithoutExtension($f.Name) + '.jpg'
    Save-Image $f.FullName "$dir\$name" 1280
    $c = $caps[$f.Name]
    [void]$gal.Add(@($name, $(if ($c) { $c.title } else { '' }), $(if ($c) { $c.subtitle } else { '' })))
  }

  [void]$result.Add([ordered]@{
    s = $cfg.slug; n = ($up.FriendlyName -split ':')[0].Trim(); v = $up.VersionName; status = $cfg.status; cats = @($cfg.cats); rel = @($cfg.rel)
    fab = $(if ($fabId) { "https://www.fab.com/listings/$fabId" } else { '' })
    color = $color; kind = $kind; engines = @($engines); plats = @($plats)
    pitch = $pitch; storeTitle = $listing.storeTitle; short = $listing.short
    intro = $listing.intro; features = $listing.features; groups = $listing.groups; setup = $listing.setup
    tech = $listing.tech; faq = $listing.faq; gal = @($gal)
    guideIntro = $guide.intro; docs = $guide.secs; log = $guide.log
  })
  Write-Host ("{0,-26} v{1,-6} {2,2} features {3,2} faq {4,2} docs {5,2} images  {6}" -f $up.FriendlyName, $up.VersionName, $listing.features.Count, $listing.faq.Count, $guide.secs.Count, $gal.Count, $cfg.status)
}

$soonList = New-Object Collections.ArrayList
foreach ($r in $Soon) {
  $up = Get-Uplugin $r
  if ($up) { [void]$soonList.Add([ordered]@{ n = $up.FriendlyName; d = $up.Description }) }
}

$data = [ordered]@{ generated = (Get-Date -Format 'yyyy-MM-dd'); seller = 'https://www.fab.com/sellers/dondev'; support = 'uedondev@gmail.com'; plugins = @($result); soon = @($soonList) }
$json = $data | ConvertTo-Json -Depth 12 -Compress
[IO.File]::WriteAllText((Join-Path $Out 'data.js'), "window.DD=$json;`n", (New-Object Text.UTF8Encoding $false))
foreach ($w in $warn) { Write-Warning $w }
$size = (Get-ChildItem $ImgDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("data.js {0:N0} KB, img {1:N1} MB" -f ((Get-Item (Join-Path $Out 'data.js')).Length / 1KB), $size)
