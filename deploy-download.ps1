$ErrorActionPreference='Continue'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$b='https://piano-stage-live-fpgoiltaexv.qoder.zone'
$s='C:\piano-next'
$t='C:\piano'
$files=@(
'assets/index-CWZbphMb.js',
'assets/index-CWkG-bnP.css',
'assets/scene3d-D1THn-ro.js',
'audio/bgm/clair-de-lune.mp3',
'audio/bgm/cyberpunk-electronic-synth.mp3',
'audio/bgm/sunset-mozart-k331.mp3',
'fonts/LICENSE-NotoSansSC.txt',
'fonts/LICENSE-NotoSerifSC.txt',
'fonts/NotoSansSC-a1237d976b0e.woff2',
'fonts/NotoSerifSC-5c3b739bb09b.woff2',
'fonts/fonts.css',
'hdri/brown_photostudio_01_1k.hdr',
'icons/apple-touch-icon.png',
'icons/icon-192.png',
'icons/icon-512.png',
'icons/icon-maskable-512.png',
'index.html',
'manifest.json',
'models/keymap.json',
'models/piano_keys.glb',
'samples/A0.mp3',
'samples/A1.mp3',
'samples/A2.mp3',
'samples/A3.mp3',
'samples/A4.mp3',
'samples/A5.mp3',
'samples/A6.mp3',
'samples/A7.mp3',
'samples/C1.mp3',
'samples/C2.mp3',
'samples/C3.mp3',
'samples/C4.mp3',
'samples/C5.mp3',
'samples/C6.mp3',
'samples/C7.mp3',
'samples/C8.mp3',
'samples/Ds1.mp3',
'samples/Ds2.mp3',
'samples/Ds3.mp3',
'samples/Ds4.mp3',
'samples/Ds5.mp3',
'samples/Ds6.mp3',
'samples/Ds7.mp3',
'samples/Fs1.mp3',
'samples/Fs2.mp3',
'samples/Fs3.mp3',
'samples/Fs4.mp3',
'samples/Fs5.mp3',
'samples/Fs6.mp3',
'samples/Fs7.mp3',
'samples/LICENSE-Salamander.txt',
'samples/manifest.json',
'songs/fa-ru-xue.mid',
'songs/hai-kuo-tian-kong.mid',
'songs/library.json',
'songs/one-last-kiss.mid',
'sw.js'
)
if(Test-Path $s){ Remove-Item $s -Recurse -Force }
New-Item -ItemType Directory -Path $s -Force | Out-Null
$fail=New-Object System.Collections.ArrayList
foreach($f in $files){
  $d=Join-Path $s ($f -replace '/',[char]92)
  $dir=Split-Path $d -Parent
  if(-not (Test-Path $dir)){ New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  try{ Invoke-WebRequest -Uri ($b+'/'+$f) -OutFile $d -UseBasicParsing -TimeoutSec 300 }
  catch{ [void]$fail.Add($f) }
}
$p=Join-Path $s 'index.html'
$c=[IO.File]::ReadAllText($p)
$c=[regex]::Replace($c,'<script data-qoder-watermark[\s\S]*?</script>','')
[IO.File]::WriteAllText($p,$c)
$all=Get-ChildItem $s -Recurse -File
$count=$all.Count
$bytes=(($all | Measure-Object Length -Sum).Sum)
if($fail.Count -gt 0 -or $count -ne $files.Count){
  Write-Output ('ABORT COUNT=' + $count + '/' + $files.Count + ' BYTES=' + $bytes + ' FAILED=' + ($fail -join '|'))
  return
}
robocopy $s $t /MIR /NFL /NDL /NJH /NJS /R:2 /W:2 | Out-Null
$after=Get-ChildItem $t -Recurse -File
Write-Output ('OK COUNT=' + $after.Count + ' BYTES=' + (($after | Measure-Object Length -Sum).Sum) + ' INDEX=' + (Get-Item (Join-Path $t 'index.html')).Length)
