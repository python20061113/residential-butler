param(
    [string]$PartsDirectory = (Join-Path (Split-Path -Parent $PSScriptRoot) 'model-parts'),
    [string]$ModelDirectory = $(if ($env:OLLAMA_MODELS) { $env:OLLAMA_MODELS } else { Join-Path $env:USERPROFILE '.ollama\models' })
)
$ErrorActionPreference = 'Stop'
$modelManifest = Join-Path $PSScriptRoot 'manifest.json'
$manifest = Get-Content -LiteralPath $modelManifest -Raw | ConvertFrom-Json
$partsDirectory = (Resolve-Path -LiteralPath $PartsDirectory).Path
$blobDirectory = Join-Path $ModelDirectory 'blobs'
$manifestDirectory = Join-Path $ModelDirectory 'manifests\hf.co\unsloth\Qwen3.5-9B-GGUF'
$partSize = 1536MB

function Restore-OllamaBlob($descriptor) {
    $hash = $descriptor.digest -replace '^sha256:', ''
    if ($hash -notmatch '^[a-f0-9]{64}$') { throw 'Invalid model manifest digest.' }
    $outputFile = Join-Path $blobDirectory "sha256-$hash"
    if (Test-Path -LiteralPath $outputFile) {
        if ((Get-FileHash -LiteralPath $outputFile -Algorithm SHA256).Hash -ieq $hash) { return }
        throw "Existing Ollama blob failed validation: $outputFile"
    }

    $pending = "$outputFile.$([guid]::NewGuid().ToString('N')).tmp"
    try {
        $writer = [IO.File]::Open($pending, [IO.FileMode]::CreateNew)
        try {
            $remaining = [long]$descriptor.size
            for ($part = 1; $remaining -gt 0; $part++) {
                $partName = 'model-{0}.part-{1:00}' -f $hash.Substring(0, 12), $part
                $partPath = Join-Path $PartsDirectory $partName
                $reader = [IO.File]::OpenRead($partPath)
                try {
                    $expected = [Math]::Min([long]$partSize, $remaining)
                    if ($reader.Length -ne $expected) { throw "Unexpected size for $partName" }
                    $reader.CopyTo($writer)
                    $remaining -= $expected
                } finally { $reader.Dispose() }
            }
        } finally { $writer.Dispose() }
        if ((Get-FileHash -LiteralPath $pending -Algorithm SHA256).Hash -ine $hash) {
            throw "SHA-256 verification failed: $outputFile"
        }
        [IO.File]::Move($pending, $outputFile)
    } finally {
        if ([IO.File]::Exists($pending)) { [IO.File]::Delete($pending) }
    }
}
New-Item -ItemType Directory -Path $blobDirectory, $manifestDirectory -Force | Out-Null
foreach ($descriptor in (@($manifest.config) + @($manifest.layers))) {
    Restore-OllamaBlob $descriptor
}
Copy-Item -LiteralPath $modelManifest -Destination (Join-Path $manifestDirectory 'Q3_K_M') -Force
Write-Output 'Installed hf.co/unsloth/Qwen3.5-9B-GGUF:Q3_K_M. Run ollama list to verify.'
