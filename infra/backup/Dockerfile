# Nightly PostgreSQL backups to S3 (a bucket separate from media, own credentials).
FROM postgres:17-alpine
LABEL com.canadacastingstudio.project="ccs"
RUN apk add --no-cache aws-cli
COPY backup.sh restore.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/backup.sh /usr/local/bin/restore.sh
ENTRYPOINT ["backup.sh"]
