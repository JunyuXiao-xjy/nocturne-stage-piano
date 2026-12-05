$ErrorActionPreference='Continue'
Import-Module WebAdministration
$site='Piano'
$path='C:\piano'
$port=8080
Write-Output ('PORT8080_INUSE=' + [bool](Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue))
if(Test-Path "IIS:\Sites\$site"){ Remove-Website -Name $site }
New-Website -Name $site -PhysicalPath $path -Port $port -ApplicationPool 'DefaultAppPool' -Force | Out-Null
$mimes=@(
 @{fileExtension='.glb';mimeType='model/gltf-binary'},
 @{fileExtension='.hdr';mimeType='application/octet-stream'},
 @{fileExtension='.mid';mimeType='audio/midi'},
 @{fileExtension='.woff2';mimeType='font/woff2'},
 @{fileExtension='.json';mimeType='application/json'},
 @{fileExtension='.mp3';mimeType='audio/mpeg'}
)
foreach($m in $mimes){
  try{ Add-WebConfigurationProperty -PSPath 'IIS:\' -Filter 'system.webServer/staticContent' -Name '.' -Value $m -ErrorAction Stop }
  catch{ }
}
icacls $path /grant 'IIS_IUSRS:(OI)(CI)RX' /T /Q | Out-Null
icacls $path /grant 'IUSR:(OI)(CI)RX' /T /Q | Out-Null
if(-not (Get-NetFirewallRule -Name 'Piano8080' -ErrorAction SilentlyContinue)){
  New-NetFirewallRule -Name 'Piano8080' -DisplayName 'Piano HTTP 8080' -Protocol TCP -LocalPort $port -Action Allow -Direction Inbound | Out-Null
}
Start-Website -Name $site
foreach($s in Get-Website){ Write-Output ('SITE=' + $s.Name + ' STATE=' + $s.State + ' PATH=' + $s.PhysicalPath + ' BIND=' + (($s.Bindings | ForEach-Object { $_.bindingInformation }) -join ',')) }
try{
  $r=Invoke-WebRequest -Uri ('http://127.0.0.1:' + $port + '/') -UseBasicParsing -TimeoutSec 30
  Write-Output ('LOCAL_OK status=' + $r.StatusCode + ' len=' + $r.RawContentLength)
}catch{ Write-Output ('LOCAL_FAIL ' + $_.Exception.Message) }
try{
  $g=Invoke-WebRequest -Uri ('http://127.0.0.1:' + $port + '/models/piano_keys.glb') -UseBasicParsing -TimeoutSec 60
  Write-Output ('GLB_OK len=' + $g.RawContentLength + ' type=' + $g.Headers['Content-Type'])
}catch{ Write-Output ('GLB_FAIL ' + $_.Exception.Message) }
