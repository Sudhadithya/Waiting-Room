# Run from the repository root. Use a fresh profile and empty workspace.
param([ValidateSet('code', 'cursor')][string]$Editor = 'code')
$ErrorActionPreference = 'Stop'
$probe = Join-Path $env:TEMP ("wr-ide-" + [guid]::NewGuid())
Write-Output $probe
New-Item -ItemType Directory -Path "$probe/workspace","$probe/profile","$probe/extensions","$probe/dev/dist" | Out-Null
Copy-Item package.json "$probe/dev"
node_modules\.bin\esbuild.cmd tests/ideHost.ts --bundle --platform=node --external:vscode "--outfile=$probe/dev/dist/extension.js"
if ($LASTEXITCODE) { throw 'Smoke test build failed' }
$cli = Get-Command "$Editor.cmd" -ErrorAction SilentlyContinue
if (!$cli -and $Editor -eq 'cursor') { throw 'Add cursor.cmd to PATH to run the Cursor smoke test.' }
if (!$cli) { $cli = Get-Command "$env:LOCALAPPDATA\Programs\Microsoft VS Code\bin\code.cmd" }
& $cli.Source --wait --disable-workspace-trust --disable-extensions --skip-welcome --skip-release-notes "--user-data-dir=$probe/profile" "--extensions-dir=$probe/extensions" "--extensionDevelopmentPath=$probe/dev" "--extensionTestsPath=$probe/dev/dist/extension.js" "$probe/workspace"
if ($LASTEXITCODE) { throw 'Editor smoke test failed' }
Get-Content "$probe/dev/dist/outcomes.json"
