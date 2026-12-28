#!/bin/sh
# Starts the vault service against Airwallex PRODUCTION (real money). Reads server/airwallex-production.env.
set -e
cd "$(dirname "$0")/.."
ENV_FILE=server/airwallex-production.env
[ -f "$ENV_FILE" ] || { echo "Copy server/airwallex-production.env.example to $ENV_FILE and fill in your Airwallex PRODUCTION keys."; exit 1; }
set -a; . "./$ENV_FILE"; set +a
[ "$AIRWALLEX_ENV" = "production" ] || { echo "This script is for AIRWALLEX_ENV=production only."; exit 1; }
case "$AIRWALLEX_CLIENT_ID$RAIL_API_KEY" in *paste-your-*|"") echo "Fill in AIRWALLEX_CLIENT_ID and RAIL_API_KEY in $ENV_FILE first."; exit 1;; esac
echo "This will connect to your Airwallex PRODUCTION account. Approved payouts move REAL money."
echo "Type exactly:  SEND REAL MONEY   to continue."
read -r ANSWER
[ "$ANSWER" = "SEND REAL MONEY" ] || { echo "Cancelled. Nothing was started."; exit 1; }
gen() { node -e "console.log(require('crypto').randomBytes($1).toString('hex'))"; }
b32() { node -e "const b=require('crypto').randomBytes(20);const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',o='';for(const x of b)bits+=x.toString(2).padStart(8,'0');for(let i=0;i<160;i+=5)o+=A[parseInt(bits.slice(i,i+5),2)];console.log(o)"; }
if [ -z "$ADMIN_SECRET" ]; then ADMIN_SECRET=$(gen 24); echo "ADMIN_SECRET=$ADMIN_SECRET" >> "$ENV_FILE"; echo "Generated ADMIN_SECRET (saved to $ENV_FILE). Use it to connect in Vault Terminal > Live service."; fi
if [ -z "$WEBHOOK_SECRET" ]; then WEBHOOK_SECRET=$(gen 24); echo "WEBHOOK_SECRET=$WEBHOOK_SECRET" >> "$ENV_FILE"; fi
if [ -z "$AGENT_TOKENS" ]; then AGENT_TOKENS="{\"$(gen 16)\":\"routing\",\"$(gen 16)\":\"settlement\",\"$(gen 16)\":\"treasury\",\"$(gen 16)\":\"auditor\",\"$(gen 16)\":\"archivist\"}"; echo "AGENT_TOKENS='$AGENT_TOKENS'" >> "$ENV_FILE"; fi
if [ -z "$ADMIN_TOTP_SECRET" ]; then ADMIN_TOTP_SECRET=$(b32); echo "ADMIN_TOTP_SECRET=$ADMIN_TOTP_SECRET" >> "$ENV_FILE"; echo "Add this to your authenticator app (manual entry, time-based): $ADMIN_TOTP_SECRET"; fi
export ADMIN_SECRET WEBHOOK_SECRET AGENT_TOKENS ADMIN_TOTP_SECRET
exec node server/vault-service.js
