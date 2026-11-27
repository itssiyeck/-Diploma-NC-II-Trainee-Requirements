Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
Function Await($WinRtTask, $ResultType) {
    $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
    $netTask = $asTask.Invoke($null, @($WinRtTask))
    $netTask.Wait(-1) | Out-Null
    $netTask.Result
}

[Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime] | Out-Null

$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$base = "C:\Users\KM100 - 1002\Downloads\RQM49-2025-TWSP-07022-0213\RQM49-2025-TWSP-07022-0213"
foreach ($sub in (Get-ChildItem -Path $base -Directory | Select-Object -First 10)) {
    # Check all images in folder for SMAW or course text
    foreach ($img in (Get-ChildItem -Path $sub.FullName -Filter "*.jpg")) {
        $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($img.FullName)) ([Windows.Storage.StorageFile])
        $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $ocrResult = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
        if ($ocrResult.Text -match "(SMAW|WELDING|DRIVING|BREAD|PASTRY|COOKERY|ELECTRICAL|SHIELDED)") {
            Write-Host "FOUND in $($sub.Name) / $($img.Name): $($Matches[0])"
            $lines = $ocrResult.Lines | Where-Object { $_.Text -match "(SMAW|WELDING|DRIVING|BREAD|PASTRY|COOKERY|ELECTRICAL|SHIELDED)" }
            foreach ($l in $lines) { Write-Host "   Line: $($l.Text)" }
        }
    }
}
