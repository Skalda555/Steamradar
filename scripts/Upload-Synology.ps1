[CmdletBinding()]
param(
    [string]$Destination
)

$ErrorActionPreference = 'Stop'
$Destination = $Destination.Trim()
if (-not $Destination) {
    $Destination = (Read-Host 'Zadejte cestu ke slozce SteamRadar na Synology')
}
$projectRoot = Split-Path -Parent $PSScriptRoot
$requiredFiles = @('Dockerfile', '.dockerignore', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts')
$requiredDirectories = @('src', 'server', 'public')

try {
    foreach ($file in $requiredFiles) {
        if (-not (Test-Path -LiteralPath (Join-Path $projectRoot $file) -PathType Leaf)) {
            throw "V projektu chybi soubor: $file"
        }
    }
    foreach ($directory in $requiredDirectories) {
        if (-not (Test-Path -LiteralPath (Join-Path $projectRoot $directory) -PathType Container)) {
            throw "V projektu chybi slozka: $directory"
        }
    }
    if (-not (Test-Path -LiteralPath $Destination -PathType Container)) {
        throw "Cilova slozka neni dostupna: $Destination. Zkontrolujte pripojeni k NAS a opravneni."
    }

    Write-Host "Kopiruji SteamRadar do: $Destination"
    foreach ($file in $requiredFiles) {
        Copy-Item -LiteralPath (Join-Path $projectRoot $file) -Destination (Join-Path $Destination $file) -Force
        Write-Host "  $file"
    }

    $composeSource = Join-Path $projectRoot 'compose.yaml'
    $composeDestination = Join-Path $Destination 'compose.yaml'
    if (-not (Test-Path -LiteralPath $composeDestination) -and (Test-Path -LiteralPath $composeSource -PathType Leaf)) {
        Copy-Item -LiteralPath $composeSource -Destination $composeDestination
        Write-Host '  compose.yaml (novy soubor)'
    } else {
        Write-Host '  Existujici compose.yaml zustava zachovan.'
    }

    foreach ($directory in $requiredDirectories) {
        $source = Join-Path $projectRoot $directory
        $target = Join-Path $Destination $directory
        Write-Host "  $directory\"
        & robocopy.exe $source $target /E /XJ /R:2 /W:2 /NFL /NDL /NJH /NJS /NP `
            /XD '.git' '.output' 'node_modules' 'data' 'secrets' 'coverage' `
            /XF '.env' '.env.*' '*.sqlite' '*.sqlite-*' '*.sqlite3' '*.sqlite3-*' '*.db' '*.db-*' '*.db3' '*.db3-*' '*.key' '*.pem' '*.pfx' '*.p12' '*.test.*' '*.spec.*'
        if ($LASTEXITCODE -ge 8) { throw "Kopirovani slozky $directory selhalo (robocopy: $LASTEXITCODE)." }
    }

    Write-Host ''
    Write-Host 'Hotovo: zdrojove soubory byly nahrany. Databaze a nastaveni NAS nebyly kopirovany.'
    Write-Host 'Pro spusteni nove verze znovu sestavte a vytvorte kontejner v Synology Container Manageru.'
    exit 0
} catch {
    Write-Error "Nahravani se nezdarilo: $($_.Exception.Message)" -ErrorAction Continue
    exit 1
}
