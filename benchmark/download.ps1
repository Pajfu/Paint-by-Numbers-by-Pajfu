$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$dest=Join-Path $PSScriptRoot 'images'
New-Item -ItemType Directory -Force $dest | Out-Null
$groups=@(
 @{name='cats';query='cat portrait'},
 @{name='dogs';query='dog portrait'},
 @{name='portraits';query='human portrait face'},
 @{name='glasses';query='portrait glasses person'},
 @{name='landscapes';query='mountain landscape'},
 @{name='architecture';query='building architecture'},
 @{name='wildlife';query='bird wildlife'},
 @{name='texture';query='flower macro'}
)
$records=@();$seen=@{}
foreach($g in $groups){
 $q=[uri]::EscapeDataString('filetype:bitmap '+$g.query)
 $u="https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=$q&gsrnamespace=6&gsrlimit=25&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800"
 $r=Invoke-RestMethod $u
 $count=0
 foreach($p in ($r.query.pages.PSObject.Properties.Value | Sort-Object index)){
  if($count -ge 5){break}
  $i=$p.imageinfo[0];$m=$i.extmetadata;$license=$m.LicenseShortName.value
  if($license -notmatch '^(CC BY|CC0|Public domain)' -or $seen.ContainsKey($p.pageid)){continue}
  $url=$i.thumburl;if(!$url){$url=$i.url}
  $name=$g.name+'-'+($count+1).ToString('00')+'.jpg';$target=Join-Path $dest $name
  try{Invoke-WebRequest $url -OutFile $target}catch{Write-Output ('Skip '+$p.title);continue}
  $records+=@{id=$g.name+'-'+($count+1).ToString('00');category=$g.name;file='images/'+$name;title=$p.title;source=$i.descriptionurl;download=$url;author=$m.Artist.value;credit=$m.Credit.value;license=$license;licenseUrl=$m.LicenseUrl.value;description=$m.ImageDescription.value;sha256=(Get-FileHash $target).Hash;modifications='Wikimedia thumbnail, max requested width 800; benchmark outputs are derivatives under the source license.';retrieved='2026-10-04'}
  $seen[$p.pageid]=$true;$count++
  Write-Output ($g.name+' '+$count+'/5')
 }
 $records | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 (Join-Path $PSScriptRoot 'manifest.json')
}
if($records.Count -ne 40){throw "Only $($records.Count) images downloaded"}
