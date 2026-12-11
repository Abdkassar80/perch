# Renders the perch icon (same design as the Android launcher icon) as a multi-size .ico.
# Usage: pwsh tools/make-icon.ps1  ->  agent/Perch.Agent/perch.ico
Add-Type -AssemblyName System.Drawing
$outDir = Join-Path $PSScriptRoot '..\agent\Perch.Agent'
$out = Join-Path (Resolve-Path -LiteralPath $outDir).Path 'perch.ico'

function New-RoundRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $p.AddArc($x, $y, $d, $d, 180, 90); $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90); $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

function New-Brush([string]$hex) { New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($hex)) }

function New-IconPng([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 256.0

    # violet gradient background (#7B5CF0 -> #5A3BD6)
    $bgRect = New-Object System.Drawing.RectangleF 0, 0, $size, $size
    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $bgRect, ([System.Drawing.ColorTranslator]::FromHtml('#7B5CF0')), ([System.Drawing.ColorTranslator]::FromHtml('#5A3BD6')), ([System.Drawing.Drawing2D.LinearGradientMode]::ForwardDiagonal)
    $bgPath = New-RoundRect 0 0 ($size - 1) ($size - 1) (56 * $s)
    $g.FillPath($bgBrush, $bgPath)
    $bgPath.Dispose(); $bgBrush.Dispose()

    # perch symbol scaled from viewBox 256 into the rounded square with safe padding
    $sym = 0.78 * $s
    $ox = ($size - 256 * $sym) / 2.0
    $oy = ($size - 256 * $sym) / 2.0
    $cream = New-Brush '#F4F1EC'
    $ink = New-Brush '#1A1817'

    # top bar with circular cutout
    $top = New-RoundRect ($ox + 24 * $sym) ($oy + 24 * $sym) (208 * $sym) (76 * $sym) (32 * $sym)
    $top.AddEllipse($ox + 178 * $sym, $oy + 46 * $sym, 32 * $sym, 32 * $sym)
    $g.FillPath($cream, $top)
    $top.Dispose()

    # bottom-left tile
    $tile = New-RoundRect ($ox + 24 * $sym) ($oy + 116 * $sym) (88 * $sym) (116 * $sym) (32 * $sym)
    $g.FillPath($cream, $tile)
    $tile.Dispose()

    # bottom-right ink ring
    $ring = New-Object System.Drawing.Drawing2D.GraphicsPath
    $ring.AddEllipse($ox + 126 * $sym, $oy + 124 * $sym, 108 * $sym, 108 * $sym)
    $ring.AddEllipse($ox + 159 * $sym, $oy + 157 * $sym, 42 * $sym, 42 * $sym)
    $g.FillPath($ink, $ring)
    $ring.Dispose()

    $cream.Dispose(); $ink.Dispose()
    $g.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return , $ms.ToArray()
}

$sizes = 16, 24, 32, 48, 64, 128, 256
$images = foreach ($sz in $sizes) { , (New-IconPng $sz) }

$fs = [System.IO.File]::Create($out)
$bw = New-Object System.IO.BinaryWriter $fs
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $sz = $sizes[$i]; $len = $images[$i].Length
    $dim = if ($sz -ge 256) { 0 } else { $sz }
    $bw.Write([byte]$dim); $bw.Write([byte]$dim)
    $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([uint16]1); $bw.Write([uint16]32)
    $bw.Write([uint32]$len); $bw.Write([uint32]$offset)
    $offset += $len
}
foreach ($img in $images) { $bw.Write([byte[]]$img) }
$bw.Close()
"icon written: $out ($((Get-Item $out).Length) bytes)"
