# Run Node or npm with a compatible runtime while keeping the system default for other projects.
$ErrorActionPreference = 'Stop'
if ($args.Count -eq 0) { throw 'Uso desde backend: .\scripts\windows.ps1 node|npm <argumentos>' }
$command = $args[0]
$arguments = @($args | Select-Object -Skip 1)
if ($command -notin 'node','npm') { throw 'Elige node o npm.' }

$candidates = @((Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue).Source)
if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
    $candidates += Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue |
        ForEach-Object { Join-Path $_.InstallLocation 'dependencies\node\bin\node.exe' }
}
$runtime = $null
foreach ($candidate in ($candidates | Select-Object -Unique)) {
    if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
        $version = (& $candidate --version).Trim().TrimStart('v').Split('-')[0]
        if ([version]$version -ge [version]'22.12.0') { $runtime = $candidate; break }
    }
}
if (-not $runtime) { throw 'YARM Community requiere Node 22.12 o posterior.' }

$previousPath = $env:Path
try {
    $env:Path = (Split-Path $runtime) + ';' + $env:Path
    if ($command -eq 'npm') {
        $npmCommand = (Get-Command npm.cmd -CommandType Application -ErrorAction Stop).Source
        $npmCli = Join-Path (Split-Path $npmCommand) 'node_modules\npm\bin\npm-cli.js'
        & $runtime $npmCli @arguments
    } else {
        & $runtime @arguments
    }
    $result = $LASTEXITCODE
} finally {
    $env:Path = $previousPath
}
exit $result
