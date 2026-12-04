param(
  [Parameter(Mandatory = $true)][string]$InputFile,
  [Parameter(Mandatory = $true)][string]$OutputFile,
  [int]$RenderWidth = 1800
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function Await($op, $resultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
  $task = $asTask.Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  $task.Result
}
function AwaitAction($op) {
  $task = $asTaskAction.Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
}

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapRotation, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'Windows OCR engine unavailable' }

$paths = Get-Content -LiteralPath $InputFile -Raw -Encoding UTF8 | ConvertFrom-Json
$results = New-Object System.Collections.ArrayList
$tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ('ojt_ocr_' + [guid]::NewGuid().ToString('N'))
[void](New-Item -ItemType Directory -Path $tempDir -Force)

function Get-Quality($text) {
  $t = ([string]$text).ToLowerInvariant() -replace '[^a-z0-9 ]', ' ' -replace '\s+', ' '
  $t = $t.Trim()
  if (-not $t) { return 0 }
  $words = $t.Split(' ')
  $common = @('republic', 'philippines', 'barangay', 'certificate', 'name', 'date', 'school', 'this', 'the', 'of', 'to', 'and', 'city', 'province', 'office', 'birth', 'medical', 'record', 'diploma', 'student', 'tesda', 'technical', 'education', 'skills', 'development', 'authority', 'region', 'division', 'district', 'learner', 'trainee', 'qualification', 'address', 'contact', 'whom', 'may', 'concern', 'certify', 'issued', 'request', 'form', 'registration', 'university', 'college', 'card', 'identification', 'resident', 'residency')
  $hits = 0
  foreach ($w in $words) { if ($common -contains $w) { $hits++ } }
  return $hits * 3 + ([Math]::Min($words.Count, 120) / 60)
}

function Read-Bitmap($decoder, $rotation) {
  $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
  $transform.Rotation = $rotation
  $op = $decoder.GetSoftwareBitmapAsync(
    [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
    [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,
    $transform,
    [Windows.Graphics.Imaging.ExifOrientationMode]::IgnoreExifOrientation,
    [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage
  )
  return Await $op ([Windows.Graphics.Imaging.SoftwareBitmap])
}

function Ocr-Bitmap($bmp) {
  $ocrOp = $engine.RecognizeAsync($bmp)
  return Await $ocrOp ([Windows.Media.Ocr.OcrResult])
}

$rotations = @(
  [Windows.Graphics.Imaging.BitmapRotation]::None,
  [Windows.Graphics.Imaging.BitmapRotation]::Clockwise90Degrees,
  [Windows.Graphics.Imaging.BitmapRotation]::Clockwise270Degrees,
  [Windows.Graphics.Imaging.BitmapRotation]::Clockwise180Degrees)

function Get-PageText($decoder) {
  $bestText = ''
  $bestQuality = -1
  $bestRotation = 0
  for ($r = 0; $r -lt $rotations.Count; $r++) {
    $bmp = Read-Bitmap $decoder $rotations[$r]
    $ocr = Ocr-Bitmap $bmp
    $text = [string]$ocr.Text
    $bmp.Dispose()
    $quality = Get-Quality $text
    if ($quality -gt $bestQuality -or ($quality -eq $bestQuality -and $text.Trim().Length -gt $bestText.Trim().Length)) {
      $bestText = $text
      $bestQuality = $quality
      switch ($r) {
        1 { $bestRotation = 90 }
        2 { $bestRotation = 270 }
        3 { $bestRotation = 180 }
        default { $bestRotation = 0 }
      }
    }
    # A clean first-pass read does not need the other rotations. Gibberish
    # (upside-down scans) and empty pages do, so keep trying.
    if ($r -eq 0 -and $bestQuality -ge 8) { break }
  }
  return @{ text = $bestText; rotation = $bestRotation; quality = $bestQuality }
}

function Read-ImageFile($path) {
  $fileOp = [Windows.Storage.StorageFile]::GetFileFromPathAsync($path)
  $sf = Await $fileOp ([Windows.Storage.StorageFile])
  $openOp = $sf.OpenAsync([Windows.Storage.FileAccessMode]::Read)
  $stream = Await $openOp ([Windows.Storage.Streams.IRandomAccessStream])
  $decoderOp = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)
  $decoder = Await $decoderOp ([Windows.Graphics.Imaging.BitmapDecoder])
  try {
    return @{ width = $decoder.PixelWidth; height = $decoder.PixelHeight; result = (Get-PageText $decoder) }
  }
  finally {
    $stream.Dispose()
  }
}

function Save-StreamToFile($stream, $path) {
  $size = [uint32]$stream.Size
  [void]$stream.Seek(0)
  $reader = New-Object Windows.Storage.Streams.DataReader($stream)
  $loadOp = $reader.LoadAsync($size)
  $loaded = Await $loadOp ([uint32])
  $bytes = New-Object 'byte[]' $loaded
  $reader.ReadBytes($bytes)
  $reader.Dispose()
  [System.IO.File]::WriteAllBytes($path, $bytes)
}

function Enhance-Image([string]$source, [string]$dest) {
  $image = [System.Drawing.Image]::FromFile($source)
  try {
    $scale = 1.0
    if ($image.Width -lt 2000) { $scale = 1.6 }
    $width = [int][Math]::Round($image.Width * $scale)
    $height = [int][Math]::Round($image.Height * $scale)
    $bmp = New-Object System.Drawing.Bitmap($width, $height)
    $graphics = [System.Drawing.Graphics]::FromImage($bmp)
    try {
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

      # Grayscale + contrast boost. Faded carbon copies and dark scans both
      # become readable for Windows OCR after this transform.
      $c = 1.9
      $offset = [single]((0.5 - 0.5 * $c) * 255)
      $matrix = New-Object System.Drawing.Imaging.ColorMatrix
      $matrix.Matrix00 = [single](0.299 * $c)
      $matrix.Matrix01 = [single](0.299 * $c)
      $matrix.Matrix02 = [single](0.299 * $c)
      $matrix.Matrix10 = [single](0.587 * $c)
      $matrix.Matrix11 = [single](0.587 * $c)
      $matrix.Matrix12 = [single](0.587 * $c)
      $matrix.Matrix20 = [single](0.114 * $c)
      $matrix.Matrix21 = [single](0.114 * $c)
      $matrix.Matrix22 = [single](0.114 * $c)
      $matrix.Matrix33 = [single]1
      $matrix.Matrix40 = $offset
      $matrix.Matrix41 = $offset
      $matrix.Matrix42 = $offset
      $matrix.Matrix44 = [single]1

      $attributes = New-Object System.Drawing.Imaging.ImageAttributes
      $attributes.SetColorMatrix($matrix)
      $rect = New-Object System.Drawing.Rectangle(0, 0, $width, $height)
      $graphics.DrawImage($image, $rect, 0, 0, $image.Width, $image.Height, [System.Drawing.GraphicsUnit]::Pixel, $attributes)
    }
    finally {
      $graphics.Dispose()
    }
    $bmp.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
  }
  finally {
    $image.Dispose()
  }
}

function Get-OcrText([string]$path, [int]$width) {
  $ext = [System.IO.Path]::GetExtension($path).ToLowerInvariant()
  $pages = @()

  if ($ext -eq '.pdf') {
    $fileOp = [Windows.Storage.StorageFile]::GetFileFromPathAsync($path)
    $sf = Await $fileOp ([Windows.Storage.StorageFile])
    $loadOp = [Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($sf)
    $pdf = Await $loadOp ([Windows.Data.Pdf.PdfDocument])
    for ($i = 0; $i -lt $pdf.PageCount; $i++) {
      $page = $pdf.GetPage($i)
      $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
      try {
        $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $opts.DestinationWidth = $width
        AwaitAction ($page.RenderToStreamAsync($stream, $opts))
        [void]$stream.Seek(0)
        $decoderOp = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)
        $decoder = Await $decoderOp ([Windows.Graphics.Imaging.BitmapDecoder])
        $pageWidth = $decoder.PixelWidth
        $pageHeight = $decoder.PixelHeight
        $result = Get-PageText $decoder

        if ($result.quality -lt 8) {
          $rawPath = Join-Path $tempDir ('page_' + [guid]::NewGuid().ToString('N') + '.png')
          $enhPath = Join-Path $tempDir ('enh_' + [guid]::NewGuid().ToString('N') + '.png')
          try {
            [void]$stream.Seek(0)
            Save-StreamToFile $stream $rawPath
            Enhance-Image $rawPath $enhPath
            $enhanced = Read-ImageFile $enhPath
            if ($enhanced.result.quality -gt $result.quality -or
                ($enhanced.result.quality -eq $result.quality -and $enhanced.result.text.Trim().Length -gt $result.text.Trim().Length)) {
              $result = $enhanced.result
            }
          }
          catch { }
          finally {
            Remove-Item -LiteralPath $rawPath -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath $enhPath -Force -ErrorAction SilentlyContinue
          }
        }

        $pages += [ordered]@{ page = ($i + 1); width = $pageWidth; height = $pageHeight; rotation = $result.rotation; text = $result.text }
      }
      finally {
        $stream.Dispose(); $page.Dispose()
      }
    }
  }
  else {
    $read = Read-ImageFile $path
    $result = $read.result
    if ($result.quality -lt 8) {
      $enhPath = Join-Path $tempDir ('enh_' + [guid]::NewGuid().ToString('N') + '.png')
      try {
        Enhance-Image $path $enhPath
        $enhanced = Read-ImageFile $enhPath
        if ($enhanced.result.quality -gt $result.quality -or
            ($enhanced.result.quality -eq $result.quality -and $enhanced.result.text.Trim().Length -gt $result.text.Trim().Length)) {
          $result = $enhanced.result
        }
      }
      catch { }
      finally {
        Remove-Item -LiteralPath $enhPath -Force -ErrorAction SilentlyContinue
      }
    }
    $pages = @([ordered]@{ page = 1; width = $read.width; height = $read.height; rotation = $result.rotation; text = $result.text })
  }
  return $pages
}

foreach ($p in $paths) {
  $entry = [ordered]@{ path = [string]$p; pages = @(); error = $null }
  try {
    if (-not (Test-Path -LiteralPath $p)) { throw 'file not found' }
    $entry.pages = @(Get-OcrText $p $RenderWidth)
  }
  catch {
    $entry.error = $_.Exception.Message
  }
  [void]$results.Add([pscustomobject]$entry)
}

Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue

$json = $results | ConvertTo-Json -Depth 8 -Compress
[System.IO.File]::WriteAllText($OutputFile, $json, (New-Object System.Text.UTF8Encoding($false)))
