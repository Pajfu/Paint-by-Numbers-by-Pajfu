param([string]$Only='')
$ErrorActionPreference='Stop'
$manifest=Join-Path $PSScriptRoot 'manifest.json'
$records=Get-Content -Raw $manifest | ConvertFrom-Json
$replacements=@{'dogs-03'='dog portrait photograph -Reinagle -Oldfield';'dogs-04'='intitle:Labrador dog';'dogs-05'='retriever dog photograph';'portraits-03'='woman face photograph portrait -painting';'landscapes-02'='intitle:Dolomites mountain';'landscapes-04'='intitle:Matterhorn intitle:Zermatt';'landscapes-05'='forest waterfall photograph'}
$seen=@{};foreach($r in $records){$seen[$r.source]=$true}
foreach($record in $records){if(!$replacements.ContainsKey($record.id) -or ($Only -and $record.id -notin $Only.Split(','))){continue};$q=[uri]::EscapeDataString('filetype:bitmap '+$replacements[$record.id]);$u="https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=$q&gsrnamespace=6&gsrlimit=30&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800";$response=Invoke-RestMethod $u;$found=$false
foreach($p in ($response.query.pages.PSObject.Properties.Value | Sort-Object index)){$i=$p.imageinfo[0];$m=$i.extmetadata;if($m.LicenseShortName.value -notmatch '^(CC BY|CC0|Public domain)' -or $seen.ContainsKey($i.descriptionurl) -or $m.Categories.value -match 'paintings|drawings|engravings'){continue};$url=$i.thumburl;if(!$url){continue};try{Invoke-WebRequest $url -OutFile (Join-Path $PSScriptRoot $record.file)}catch{continue};$record.title=$p.title;$record.source=$i.descriptionurl;$record.download=$url;$record.author=$m.Artist.value;$record.credit=$m.Credit.value;$record.license=$m.LicenseShortName.value;$record.licenseUrl=$m.LicenseUrl.value;$record.description=$m.ImageDescription.value;$record.sha256=(Get-FileHash (Join-Path $PSScriptRoot $record.file)).Hash;$record.retrieved='2026-10-05';$seen[$record.source]=$true;$found=$true;Write-Output ($record.id+': '+$record.title);break}
if(!$found){throw ('No replacement for '+$record.id)}
}
$records | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 $manifest
