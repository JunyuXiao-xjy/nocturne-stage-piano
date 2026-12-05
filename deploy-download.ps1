$ErrorActionPreference='Continue'
[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
$b='https://nocturne-piano-stage-joutm8afoz6.qoder.zone'
$o='C:\piano'
$files=@(
'assets/index-BIn-S4Qh.css',
'assets/index-CfzScHBV.js',
'assets/scene3d-DjQNqKFJ.js',
'audio/bgm/clair-de-lune.mp3',
'audio/bgm/cyberpunk-electronic-synth.mp3',
'audio/bgm/sunset-mozart-k331.mp3',
'fonts/LICENSE-NotoSansSC.txt',
'fonts/LICENSE-NotoSerifSC.txt',
'fonts/NotoSansSC-a1237d976b0e.woff2',
'fonts/NotoSerifSC-5c3b739bb09b.woff2',
'fonts/fonts.css',
'hdri/brown_photostudio_01_1k.hdr',
'index.html',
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
'songs/one-last-kiss.mid'
)
New-Item -ItemType Directory -Path $o -Force | Out-Null
$fail=New-Object System.Collections.ArrayList
foreach($f in $files){
  $d=Join-Path $o ($f -replace '/',[char]92)
  $dir=Split-Path $d -Parent
  if(-not (Test-Path $dir)){ New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  try{ Invoke-WebRequest -Uri ($b+'/'+$f) -OutFile $d -UseBasicParsing -TimeoutSec 300 }
  catch{ [void]$fail.Add($f) }
}
$p=Join-Path $o 'index.html'
$c=[IO.File]::ReadAllText($p)
$c=[regex]::Replace($c,'<script data-qoder-watermark[\s\S]*?</script>','')
[IO.File]::WriteAllText($p,$c)
$all=Get-ChildItem $o -Recurse -File
Write-Output ('COUNT=' + $all.Count + ' BYTES=' + (($all | Measure-Object Length -Sum).Sum) + ' FAILED=' + ($fail -join '|'))