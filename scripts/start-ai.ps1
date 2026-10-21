$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Zainstaluj Node.js 24 i zależności programu według README.' }
$oldKey = $env:OPENAI_API_KEY
try {
    if (-not $env:OPENAI_API_KEY) {
        $secureKey = Read-Host 'Klucz API OpenAI (Enter = praca bez API)' -AsSecureString
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
        try { $env:OPENAI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
        finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    }
    node scripts/ai-bridge.cjs --open
} finally { $env:OPENAI_API_KEY = $oldKey }
