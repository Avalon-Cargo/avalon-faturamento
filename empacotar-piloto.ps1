$ErrorActionPreference = 'Stop'
$projetoAvalon = $PSScriptRoot
$temporarioAvalon = Join-Path ([IO.Path]::GetTempPath()) ('avalon-pacote-' + [Guid]::NewGuid().ToString('N'))
$saidaAvalon = Join-Path $projetoAvalon 'Avalon - Piloto unificado.zip'
$executavelAvalon = (Get-Command node.exe).Source
& $executavelAvalon (Join-Path $projetoAvalon 'preparar.cjs')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o piloto.' }
$financeiroAvalon = [IO.File]::ReadAllText((Join-Path $projetoAvalon 'dist/index.html'))
$agendaAvalon = [IO.File]::ReadAllText((Join-Path $projetoAvalon 'dist/agenda.html'))
$dadosAvalon = [regex]::Match($financeiroAvalon,'<script id="base-avalon" type="application/json">(.+?)</script>').Groups[1].Value
if ($dadosAvalon -ne '{"nome":"","linhas":[]}' -or -not $agendaAvalon.Contains('<script id="viagens" type="application/json">{}</script>')) { throw 'A distribuição de instalação deve conter somente o cenário de exemplo.' }
$appAvalon = Join-Path $temporarioAvalon 'app'
$modelosAvalon = Join-Path $appAvalon 'modelos'
$runtimeAvalon = Join-Path $temporarioAvalon 'runtime'
New-Item -ItemType Directory -Path $modelosAvalon,$runtimeAvalon -Force | Out-Null
foreach ($nomeAvalon in 'piloto-servidor.cjs','piloto-http.cjs','piloto-banco.cjs','piloto-sessao.js','fluxo-faturamento.js','agenda-rapida.js','gestao-modelo.js','centro-modelo.js') {
  Copy-Item -LiteralPath (Join-Path $projetoAvalon $nomeAvalon) -Destination $appAvalon
}
Copy-Item -LiteralPath (Join-Path $projetoAvalon 'dist/index.html') -Destination (Join-Path $modelosAvalon 'financeiro.template')
Copy-Item -LiteralPath (Join-Path $projetoAvalon 'dist/agenda.html') -Destination (Join-Path $modelosAvalon 'agenda.template')
Copy-Item -LiteralPath $executavelAvalon -Destination $runtimeAvalon
Copy-Item -LiteralPath (Join-Path (Split-Path $executavelAvalon) 'LICENSE') -Destination $runtimeAvalon
$iniciarAvalon = "@echo off`r`nsetlocal`r`ncd /d `"%~dp0`"`r`n`"runtime\node.exe`" `"app\piloto-servidor.cjs`" --abrir`r`nif errorlevel 1 pause`r`n"
[IO.File]::WriteAllText((Join-Path $temporarioAvalon 'Iniciar Avalon.cmd'),$iniciarAvalon,[Text.Encoding]::ASCII)
Copy-Item -LiteralPath (Join-Path $projetoAvalon 'Piloto unificado.txt') -Destination (Join-Path $temporarioAvalon 'Leia-me.txt')
Add-Type -AssemblyName System.IO.Compression.FileSystem
$arquivoAvalon = Join-Path ([IO.Path]::GetTempPath()) ('avalon-' + [Guid]::NewGuid().ToString('N') + '.zip')
[IO.Compression.ZipFile]::CreateFromDirectory($temporarioAvalon,$arquivoAvalon,[IO.Compression.CompressionLevel]::Optimal,$false)
Copy-Item -LiteralPath $arquivoAvalon -Destination $saidaAvalon -Force
Get-Item -LiteralPath $saidaAvalon | Select-Object FullName,Length