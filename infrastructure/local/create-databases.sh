#!/bin/sh
# For each service: a database that other services can't connect to, an owner that
# runs migrations, and an app account that can read and write rows but not change
# the tables. Runs by itself when the data volume is empty. After a service was
# added, run it again; it leaves what exists alone:
#   docker compose -f infrastructure/local/compose.yaml exec postgres \
#     /docker-entrypoint-initdb.d/create-databases.sh
set -eu
sql() { psql -v ON_ERROR_STOP=1 -qAt -U postgres "$@"; }
for service in $SERVICES; do
  for role in "${service}_owner" "${service}_app"; do
    [ -n "$(sql -c "select 1 from pg_roles where rolname = '$role'")" ] ||
      sql -c "create role $role login password 'local-only'"
  done
  for database in "${service}_service" "${service}_service_test"; do
    [ -n "$(sql -c "select 1 from pg_database where datname = '$database'")" ] && continue
    sql -c "create database $database owner ${service}_owner"
    sql -d "$database" <<SQL
revoke all on database $database from public;
grant connect on database $database to ${service}_app;
alter default privileges for role ${service}_owner
  grant select, insert, update, delete on tables to ${service}_app;
SQL
  done
  # Tests don't need to survive a crash, so they don't wait for the disk. On a busy
  # computer one such wait can take longer than a test may.
  sql -c "alter database ${service}_service_test set synchronous_commit = off"
done
