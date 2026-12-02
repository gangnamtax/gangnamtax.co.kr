# Render scripts/<name>.html at 1200x630 and save it as images/<name>.jpg
# Usage: make-og-main.ps1            -> og-main
#        make-og-main.ps1 og-profile -> og-profile
param([string]$Name = 'og-main')
$root   = Split-Path -Parent $PSScriptRoot
$src    = Join-Path $PSScriptRoot "$Name.html"
$png    = Join-Path $env:TEMP "$Name.png"
$jpg    = Join-Path $root "images\$Name.jpg"
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'

& $chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
    --window-size=1200,630 --virtual-time-budget=5000 `
    "--screenshot=$png" ("file:///" + ($src -replace '\\', '/')) | Out-Null

Add-Type -AssemblyName System.Drawing
$img   = [System.Drawing.Image]::FromFile($png)
$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$ep    = New-Object System.Drawing.Imaging.EncoderParameters 1
$ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 90L
$img.Save($jpg, $codec, $ep)
"{0} ({1}x{2}, {3:N0} bytes)" -f $jpg, $img.Width, $img.Height, (Get-Item $jpg).Length
$img.Dispose()
Remove-Item $png
