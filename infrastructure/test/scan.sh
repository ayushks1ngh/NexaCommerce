#!/bin/sh
# Looks for known vulnerabilities and for secrets in the images. Fails on serious
# vulnerabilities that somebody already fixed: then build again, or use a newer base
# image or package. Needs the images built:
#   docker compose -f infrastructure/local/shop.yaml build
set -eu
scanner=aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36
dir=$(mktemp -d)
trap 'rm -f "$dir/image.tar"; rmdir "$dir"' EXIT
result=0
for name in user product cart inventory order notification gateway web; do
  echo "== $name"
  # As a file: the scanner needs no access to Docker, which would be access to everything.
  docker save "nexacommerce/$name:${TAG:-local}" -o "$dir/image.tar"
  docker run --rm -v "$dir:/scan:ro" -v nexacommerce-scanner:/root/.cache "$scanner" image --quiet \
    --scanners vuln,secret --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 \
    --input /scan/image.tar >"$dir.txt" || { cat "$dir.txt"; result=1; }
done
rm -f "$dir.txt"
exit $result
