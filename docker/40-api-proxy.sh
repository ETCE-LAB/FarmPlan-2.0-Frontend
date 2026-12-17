#!/bin/sh

set -eu

snippet=/etc/nginx/snippets/api-proxy.conf
rm -f "$snippet"

if [ -z "${API_UPSTREAM:-}" ]; then
  
  printf 'location /api/ {\n  return 503;\n}\n' > "$snippet"
  echo "api-proxy: API_UPSTREAM not set, /api/ answers 503"
  exit 0
fi

if ! printf '%s' "$API_UPSTREAM" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]+)?$'; then
  echo "api-proxy: API_UPSTREAM must look like http://host:port without a path" >&2
  exit 1
fi

# Catalog dataset uploads (admin only) can be large; stream them to the gateway unbuffered.
max_upload="${API_MAX_UPLOAD_SIZE:-2g}"
if ! printf '%s' "$max_upload" | grep -Eq '^[0-9]+[kmgKMG]?$'; then
  echo "api-proxy: API_MAX_UPLOAD_SIZE must look like 2g, 500m or 1048576" >&2
  exit 1
fi

cat > "$snippet" <<CONF
location = /api/v1/catalog/uploads {
  client_max_body_size $max_upload;
  proxy_request_buffering off;
  proxy_read_timeout 3600s;
  proxy_send_timeout 3600s;
  proxy_pass $API_UPSTREAM;
  proxy_http_version 1.1;
  proxy_set_header Host \$http_host;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;
}

location /api/ {
  proxy_pass $API_UPSTREAM;
  proxy_http_version 1.1;
  proxy_set_header Host \$http_host;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;
}
CONF
echo "api-proxy: /api/ -> $API_UPSTREAM (uploads up to $max_upload)"
