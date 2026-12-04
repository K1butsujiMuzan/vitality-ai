param([string]$Directory, [string]$Out)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Storage.FileAccessMode,Windows.Storage,ContentType=WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Await($operation,[Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null,@($operation)); $task.GetAwaiter().GetResult()
}
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('ru'))
if($null -eq $engine){throw 'Russian OCR unavailable'}
$completed = [Collections.Generic.HashSet[string]]::new()
if (Test-Path -LiteralPath $Out) {
 foreach ($line in Get-Content -LiteralPath $Out -Encoding UTF8) {
  try { $row = $line | ConvertFrom-Json -ErrorAction Stop; if ($row.key -and $row.status -ne 'ocr-error') { $null = $completed.Add($row.key) } } catch {}
 }
}
$writer = [IO.StreamWriter]::new($Out,$true,[Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true
try {
 foreach($image in Get-ChildItem -LiteralPath $Directory -Filter '*.png' | Sort-Object Name){
  if ($completed.Contains($image.BaseName)) { continue }
  $stream=$null; $bitmap=$null; $dataWriter=$null
  try {
   $null = [Windows.Storage.Streams.InMemoryRandomAccessStream,Windows.Storage.Streams,ContentType=WindowsRuntime]
   $null = [Windows.Storage.Streams.DataWriter,Windows.Storage.Streams,ContentType=WindowsRuntime]
   $stream = [Windows.Storage.Streams.InMemoryRandomAccessStream]::new()
   $dataWriter = [Windows.Storage.Streams.DataWriter]::new($stream)
   $dataWriter.WriteBytes([IO.File]::ReadAllBytes($image.FullName))
   $null = Await ($dataWriter.StoreAsync()) ([uint32])
   $null = $dataWriter.DetachStream()
   $stream.Seek(0)
   $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
   $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
   $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
   $t = $result.Text
   $status = 'reviewed'
   if($t -match '(?i)для\s+служебного\s+пользования|совершенно\s+секретно|особой\s+важности|гриф\s+секретности|конфиденциально|ограниченного\s+доступа|(?<!\p{L})ДСП(?!\p{L})'){ $status = 'restricted'; $t = $null }
   elseif($t -match '(?i)снилс|паспорт\s+(серия|гражданина)|адрес\s+(регистрации|места\s+жительства)|дата\s+рождения|персональные\s+данные|банковск(ие|их)\s+реквизит') { $status = 'personal-review'; $t = $null }
   $checksumPath = Join-Path $image.DirectoryName ($image.BaseName + '.sha256')
   $checksum = if (Test-Path -LiteralPath $checksumPath) { (Get-Content -Raw -LiteralPath $checksumPath).Trim() } else { $null }
   $writer.WriteLine((@{ key=$image.BaseName; status=$status; text=$t; sha256=$checksum } | ConvertTo-Json -Compress))
  } catch {
   $writer.WriteLine((@{ key=$image.BaseName; status='ocr-error'; error=$_.Exception.GetType().Name } | ConvertTo-Json -Compress))
  } finally { if($dataWriter){$dataWriter.Dispose()}; if($bitmap){$bitmap.Dispose()}; if($stream){$stream.Dispose()} }
 }
} finally { $writer.Dispose() }
