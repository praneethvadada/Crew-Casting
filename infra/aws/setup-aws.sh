#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# One-time AWS setup for Canada Casting Studio — everything in Canada (ca-central-1).
#
#   ./infra/aws/setup-aws.sh --domain canadacastingstudio.com --env prod [--env-file .env.production] [--ses]
#
# Run on YOUR computer with the AWS CLI logged in as an administrator
# (`aws configure` or `aws sso login`). Safe to re-run: existing resources are kept.
#
# Creates:
#   • media bucket   ccs-media-<env>-<account>   private, SSE-S3 encrypted, TLS-only, versioned,
#                    CORS for https://<domain>, non-current versions deleted after 30 days
#   • backup bucket  ccs-backups-<env>-<account> private, encrypted, TLS-only, backups kept 30 days
#   • IAM user ccs-media-<env>   → read/write/delete in the media bucket only (+ GetBucketLocation)
#   • IAM user ccs-backup-<env>  → add/read backups only (cannot delete them)
#   • access keys for both, written to --env-file (default .env.production, git-ignored)
#   • with --ses: an Amazon SES identity for <domain> in ca-central-1 and the DKIM DNS records to add
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

REGION="ca-central-1"
DOMAIN=""; ENVNAME="prod"; ENV_FILE=".env.production"; SES=0
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --env) ENVNAME="$2"; shift 2 ;;
    --env-file) ENV_FILE="$2"; shift 2 ;;
    --ses) SES=1; shift ;;
    *) echo "Unknown option $1"; exit 1 ;;
  esac
done
[ -n "$DOMAIN" ] || { echo "Usage: $0 --domain <domain> [--env prod|staging] [--env-file .env.production] [--ses]"; exit 1; }
command -v aws >/dev/null || { echo "Install the AWS CLI first: https://aws.amazon.com/cli/"; exit 1; }

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
MEDIA_BUCKET="ccs-media-${ENVNAME}-${ACCOUNT}"
BACKUP_BUCKET="ccs-backups-${ENVNAME}-${ACCOUNT}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "AWS account $ACCOUNT · region $REGION (Canada) · environment $ENVNAME · domain $DOMAIN"

bucket() {
  local b="$1"
  if aws s3api head-bucket --bucket "$b" 2>/dev/null; then
    echo "• bucket $b exists"
  else
    aws s3api create-bucket --bucket "$b" --region "$REGION" --create-bucket-configuration LocationConstraint="$REGION" >/dev/null
    echo "• created bucket $b"
  fi
  local loc; loc="$(aws s3api get-bucket-location --bucket "$b" --query LocationConstraint --output text)"
  [ "$loc" = "$REGION" ] || { echo "!! $b is in $loc, not $REGION — refusing to continue"; exit 1; }
  aws s3api put-public-access-block --bucket "$b" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-encryption --bucket "$b" --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"},"BucketKeyEnabled":true}]}'
  aws s3api put-bucket-versioning --bucket "$b" --versioning-configuration Status=Enabled
  cat > "$TMP/tls.json" <<JSON
{"Version":"2012-10-17","Statement":[{"Sid":"TlsOnly","Effect":"Deny","Principal":"*","Action":"s3:*",
"Resource":["arn:aws:s3:::$b","arn:aws:s3:::$b/*"],"Condition":{"Bool":{"aws:SecureTransport":"false"}}}]}
JSON
  aws s3api put-bucket-policy --bucket "$b" --policy "file://$TMP/tls.json"
}

echo "── Buckets"
bucket "$MEDIA_BUCKET"
bucket "$BACKUP_BUCKET"

cat > "$TMP/cors.json" <<JSON
{"CORSRules":[{"AllowedOrigins":["https://$DOMAIN","https://www.$DOMAIN"],"AllowedMethods":["PUT","GET","HEAD"],
"AllowedHeaders":["content-type","content-length"],"ExposeHeaders":["ETag"],"MaxAgeSeconds":3000}]}
JSON
aws s3api put-bucket-cors --bucket "$MEDIA_BUCKET" --cors-configuration "file://$TMP/cors.json"

cat > "$TMP/media-lifecycle.json" <<'JSON'
{"Rules":[
 {"ID":"purge-deleted-copies-30d","Status":"Enabled","Filter":{},"NoncurrentVersionExpiration":{"NoncurrentDays":30},"Expiration":{"ExpiredObjectDeleteMarker":true}},
 {"ID":"abort-incomplete-uploads","Status":"Enabled","Filter":{},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":1}}]}
JSON
aws s3api put-bucket-lifecycle-configuration --bucket "$MEDIA_BUCKET" --lifecycle-configuration "file://$TMP/media-lifecycle.json"

cat > "$TMP/backup-lifecycle.json" <<'JSON'
{"Rules":[{"ID":"keep-backups-30d","Status":"Enabled","Filter":{},"Expiration":{"Days":30},"NoncurrentVersionExpiration":{"NoncurrentDays":1},
"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":1}}]}
JSON
aws s3api put-bucket-lifecycle-configuration --bucket "$BACKUP_BUCKET" --lifecycle-configuration "file://$TMP/backup-lifecycle.json"
echo "• CORS, encryption, TLS-only, versioning and lifecycle rules applied"

user() {
  local u="$1" policy="$2"
  aws iam get-user --user-name "$u" >/dev/null 2>&1 || { aws iam create-user --user-name "$u" >/dev/null; echo "• created IAM user $u"; }
  aws iam put-user-policy --user-name "$u" --policy-name "ccs-least-privilege" --policy-document "file://$policy"
}

echo "── Access (least privilege)"
cat > "$TMP/media-policy.json" <<JSON
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":"arn:aws:s3:::$MEDIA_BUCKET/*"},
 {"Effect":"Allow","Action":["s3:ListBucket","s3:GetBucketLocation"],"Resource":"arn:aws:s3:::$MEDIA_BUCKET"}]}
JSON
cat > "$TMP/backup-policy.json" <<JSON
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":["s3:PutObject","s3:GetObject"],"Resource":"arn:aws:s3:::$BACKUP_BUCKET/*"},
 {"Effect":"Allow","Action":["s3:ListBucket","s3:GetBucketLocation"],"Resource":"arn:aws:s3:::$BACKUP_BUCKET"}]}
JSON
user "ccs-media-$ENVNAME" "$TMP/media-policy.json"
user "ccs-backup-$ENVNAME" "$TMP/backup-policy.json"

new_key() {
  local u="$1"
  if [ "$(aws iam list-access-keys --user-name "$u" --query 'length(AccessKeyMetadata)' --output text)" != "0" ]; then
    echo "SKIP"; return
  fi
  aws iam create-access-key --user-name "$u" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text
}

set_env() { # key value — update or append in ENV_FILE
  local k="$1" v="$2"
  touch "$ENV_FILE"; chmod 600 "$ENV_FILE"
  if grep -q "^$k=" "$ENV_FILE"; then
    awk -v k="$k" -v v="$v" 'BEGIN{FS=OFS="="} $1==k{print k"="v; next} {print}' "$ENV_FILE" > "$ENV_FILE.tmp" && mv "$ENV_FILE.tmp" "$ENV_FILE"
  else
    echo "$k=$v" >> "$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
}

set_env S3_REGION "$REGION"; set_env S3_BUCKET "$MEDIA_BUCKET"; set_env S3_ENDPOINT ""; set_env S3_PUBLIC_ENDPOINT ""
set_env S3_FORCE_PATH_STYLE "false"; set_env S3_SSE "AES256"
set_env BACKUP_S3_BUCKET "$BACKUP_BUCKET"; set_env BACKUP_AWS_REGION "$REGION"

read -r MID MSECRET <<<"$(new_key "ccs-media-$ENVNAME")"
if [ "$MID" = "SKIP" ]; then echo "• ccs-media-$ENVNAME already has an access key — kept (rotate it in the IAM console if needed)"
else set_env S3_ACCESS_KEY_ID "$MID"; set_env S3_SECRET_ACCESS_KEY "$MSECRET"; echo "• media access key written to $ENV_FILE"; fi
read -r BID BSECRET <<<"$(new_key "ccs-backup-$ENVNAME")"
if [ "$BID" = "SKIP" ]; then echo "• ccs-backup-$ENVNAME already has an access key — kept"
else set_env BACKUP_AWS_ACCESS_KEY_ID "$BID"; set_env BACKUP_AWS_SECRET_ACCESS_KEY "$BSECRET"; echo "• backup access key written to $ENV_FILE"; fi

if [ "$SES" = "1" ]; then
  echo "── Email (Amazon SES, $REGION)"
  if ! aws sesv2 get-email-identity --email-identity "$DOMAIN" --region "$REGION" >/dev/null 2>&1; then
    aws sesv2 create-email-identity --email-identity "$DOMAIN" --region "$REGION" >/dev/null
    echo "• created SES identity $DOMAIN"
  fi
  echo "Add these DNS records in Cloudflare (DNS only / grey cloud):"
  for t in $(aws sesv2 get-email-identity --email-identity "$DOMAIN" --region "$REGION" --query 'DkimAttributes.Tokens' --output text); do
    echo "  CNAME  ${t}._domainkey.$DOMAIN  →  ${t}.dkim.amazonses.com"
  done
  echo "  TXT    $DOMAIN  →  \"v=spf1 include:amazonses.com ~all\""
  echo "  TXT    _dmarc.$DOMAIN  →  \"v=DMARC1; p=quarantine; rua=mailto:privacy@$DOMAIN\""
  echo "Then: SES console → SMTP settings → Create SMTP credentials → put them in SMTP_USER / SMTP_PASS,"
  echo "and request production access (SES starts in sandbox mode)."
fi

echo
echo "Done. Media: $MEDIA_BUCKET · Backups: $BACKUP_BUCKET · Region: $REGION (Canada)"
echo "Values were written to $ENV_FILE — keep it private (it contains secret keys)."
