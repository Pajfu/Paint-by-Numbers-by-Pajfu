$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Zainstaluj Node.js 24 i zależności programu według README.' }
$oldKey = $env:OPENAI_API_KEY
$oldCFToken = $env:CLOUDFLARE_API_TOKEN
$oldCFAccount = $env:CLOUDFLARE_ACCOUNT_ID
function Read-LocalSecret([string]$prompt) {
    $secureKey = Read-Host $prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}
try {
    Write-Host '1 = OpenAI, 2 = Cloudflare, 3 = oba. Enter = tylko dane ze srodowiska lub praca bez API.'
    $choice = Read-Host 'Skonfiguruj dostawce'
    if ($choice -in @('1', '3') -and -not $env:OPENAI_API_KEY) {
        $env:OPENAI_API_KEY = Read-LocalSecret 'Klucz API OpenAI (Enter = pomin)'
    }
    if ($choice -in @('2', '3')) {
        if (-not $env:CLOUDFLARE_ACCOUNT_ID) { $env:CLOUDFLARE_ACCOUNT_ID = (Read-Host 'Cloudflare Account ID (32 znaki hex)').Trim() }
        if (-not $env:CLOUDFLARE_API_TOKEN) { $env:CLOUDFLARE_API_TOKEN = Read-LocalSecret 'Token API Cloudflare Workers AI (Enter = pomin)' }
    }
    node scripts/ai-bridge.cjs --open
} finally {
    $env:OPENAI_API_KEY = $oldKey
    $env:CLOUDFLARE_API_TOKEN = $oldCFToken
    $env:CLOUDFLARE_ACCOUNT_ID = $oldCFAccount
}
