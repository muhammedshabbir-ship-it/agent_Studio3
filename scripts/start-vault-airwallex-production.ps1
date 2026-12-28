# Starts the vault service against Airwallex PRODUCTION (real money). Reads server\airwallex-production.env.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$f = "server\airwallex-production.env"
if (-not (Test-Path $f)) { Write-Host "Copy server\airwallex-production.env.example to $f and fill in your Airwallex PRODUCTION keys."; exit 1 }
function Gen($n) { -join ((1..$n) | ForEach-Object { "{0:x2}" -f (Get-Random -Maximum 256) }) }
function B32 { $A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; -join ((1..32) | ForEach-Object { $A[(Get-Random -Maximum 32)] }) }
Get-Content $f | ForEach-Object { if ($_ -match '^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$' -and -not $_.TrimStart().StartsWith("#")) { $v = $Matches[2].Trim("'",'"'); [Environment]::SetEnvironmentVariable($Matches[1], $v, "Process") } }
if ($env:AIRWALLEX_ENV -ne "production") { Write-Host "This script is for AIRWALLEX_ENV=production only."; exit 1 }
if (-not $env:AIRWALLEX_CLIENT_ID -or -not $env:RAIL_API_KEY -or $env:AIRWALLEX_CLIENT_ID -like "*paste-your-*" -or $env:RAIL_API_KEY -like "*paste-your-*") { Write-Host "Fill in AIRWALLEX_CLIENT_ID and RAIL_API_KEY in $f first."; exit 1 }
Write-Host "This will connect to your Airwallex PRODUCTION account. Approved payouts move REAL money."
$a = Read-Host "Type exactly: SEND REAL MONEY"
if ($a -cne "SEND REAL MONEY") { Write-Host "Cancelled. Nothing was started."; exit 1 }
if (-not $env:ADMIN_SECRET) { $env:ADMIN_SECRET = Gen 24; Add-Content $f "ADMIN_SECRET=$($env:ADMIN_SECRET)"; Write-Host "Generated ADMIN_SECRET (saved to $f)." }
if (-not $env:WEBHOOK_SECRET) { $env:WEBHOOK_SECRET = Gen 24; Add-Content $f "WEBHOOK_SECRET=$($env:WEBHOOK_SECRET)" }
if (-not $env:AGENT_TOKENS) { $env:AGENT_TOKENS = "{`"$(Gen 16)`":`"routing`",`"$(Gen 16)`":`"settlement`",`"$(Gen 16)`":`"treasury`",`"$(Gen 16)`":`"auditor`",`"$(Gen 16)`":`"archivist`"}"; Add-Content $f "AGENT_TOKENS='$($env:AGENT_TOKENS)'" }
if (-not $env:ADMIN_TOTP_SECRET) { $env:ADMIN_TOTP_SECRET = B32; Add-Content $f "ADMIN_TOTP_SECRET=$($env:ADMIN_TOTP_SECRET)"; Write-Host "Add this to your authenticator app (manual entry, time-based): $($env:ADMIN_TOTP_SECRET)" }
node server/vault-service.js
