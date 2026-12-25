#!/bin/sh
# Runs once, when the data volume is empty. For each service: a database that
# other services can't connect to, an owner that runs migrations, and an app
# account that can read and write rows but not change the tables.
set -eu
for service in $SERVICES; do
  psql -v ON_ERROR_STOP=1 -U postgres <<SQL
create role ${service}_owner login password 'local-only';
create role ${service}_app login password 'local-only';
SQL
  for database in "${service}_service" "${service}_service_test"; do
    psql -v ON_ERROR_STOP=1 -U postgres <<SQL
create database $database owner ${service}_owner;
revoke all on database $database from public;
grant connect on database $database to ${service}_app;
\connect $database
alter default privileges for role ${service}_owner
  grant select, insert, update, delete on tables to ${service}_app;
SQL
  done
done
