$ErrorActionPreference='Stop'
$probe=Join-Path $env:TEMP ("wr-hook-check-"+[guid]::NewGuid())
Write-Output $probe
$security=New-Object System.Security.AccessControl.DirectorySecurity
$user=[Security.Principal.WindowsIdentity]::GetCurrent().User
$security.SetOwner($user)
$security.SetAccessRuleProtection($true,$false)
$security.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($user,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
[System.IO.Directory]::CreateDirectory($probe,$security) | Out-Null
node_modules\.bin\esbuild.cmd tests/spikes/capture.ts --bundle --platform=node "--outfile=$probe/capture.cjs"
$inputLine='{"session_id":"mock-session","hook_event_name":"Stop","prompt":"private-test"}'
$inputLine | node "$probe/capture.cjs" claude
$inputLine | node "$probe/capture.cjs" claude
$file=Join-Path $probe 'signals.jsonl'
$lines=Get-Content -LiteralPath $file
if ($lines.Count -ne 2 -or $lines -match 'private-test|mock-session') {throw 'Expected two sanitized lines'}
New-Item -ItemType HardLink -Path "$probe/duplicate" -Target $file | Out-Null
$inputLine | node "$probe/capture.cjs" claude
if ((Get-Content -LiteralPath $file).Count -ne 2) {throw 'Unexpected write to linked file'}
Write-Output 'Private append, sanitization and hard-link refusal passed.'
