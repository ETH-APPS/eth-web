safe_staging_aliases() {
  local aliases alias has_route=false
  aliases="$(docker inspect --format '{{with index .NetworkSettings.Networks "eth-web_default"}}{{range .Aliases}}{{println .}}{{end}}{{end}}' "$1")" || return 1
  while IFS= read -r alias; do
    [[ "$alias" != web ]] || return 1
    if [[ "$alias" == web-staging ]]; then has_route=true; fi
  done <<< "$aliases"
  [[ "$has_route" == true ]]
}

web_path_ok() {
  local container_id="$1" path="$2"
  docker exec "$container_id" node -e '
    fetch("http://127.0.0.1:3000" + process.argv[1], {
      redirect: "manual", signal: AbortSignal.timeout(20000)
    }).then(response => process.exit(response.status === 200 ? 0 : 1))
      .catch(() => process.exit(1))
  ' "$path"
}
article_routes_ok() {
  local container_id="$1" path
  for path in /api/article-homepage /artikel; do
    web_path_ok "$container_id" "$path" || { log "article probe failed: ${path}"; return 1; }
  done
}

article_runtime_matches() {
  local other=production api_url expected unexpected
  [[ "$SCOPE" != production ]] || other=staging
  api_url="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$1" | sed -n 's/^NUXT_API_BASE_URL=//p')" || return 1
  expected="$(docker inspect --format "{{with index .NetworkSettings.Networks \"eth-cms-${SCOPE}_egress\"}}connected{{end}}" "$1")" || return 1
  unexpected="$(docker inspect --format "{{with index .NetworkSettings.Networks \"eth-cms-${other}_egress\"}}connected{{end}}" "$1")" || return 1
  [[ "$api_url" == http://api:3001 && "$expected" == connected && -z "$unexpected" ]]
}

web_environment() {
  local -a lines
  if [[ "$SCOPE" == staging ]]; then
    root_file /etc/eth-web/staging/ducking.env 600
    mapfile -t lines < /etc/eth-web/staging/ducking.env
    [[ ${#lines[@]} == 1 && ${lines[0]} =~ ^NUXT_DUCKING_SIGNING_SECRET=[^[:space:]]+$ ]] || fail 'invalid staging Ducking env'
  else
    local site=/etc/eth-web/site-url secret=/etc/eth-web/ducking-signing-secret-gateway
    local captcha=/etc/eth-web/recaptcha.env
    root_file "$captcha" 600
    mapfile -t lines < "$captcha"
    [[ ${#lines[@]} == 1 && ${lines[0]} =~ ^NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY=[A-Za-z0-9_-]{20,200}$ ]] || fail 'invalid production reCAPTCHA site key file'
    [[ -f "$site" && ! -L "$site" && "$(stat -c '%U:%G %a %h' "$site")" =~ ^root:root\ (600|644)\ 1$ ]] || fail 'unsafe production site URL file'
    mapfile -t lines < "$site"
    [[ ${#lines[@]} == 1 && ${lines[0]} =~ ^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$ ]] || fail 'invalid production site URL'
    SITE_URL="${lines[0]}"
    root_file "$secret" 600
    mapfile -t lines < "$secret"
    [[ ${#lines[@]} == 1 && -n ${lines[0]} ]] || fail 'invalid production signing secret file'
    SIGNING_SECRET="${lines[0]}"
  fi
}

web_protected() {
  [[ "$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")" == "$TUNNEL_ID" ]] || return 1
  [[ "$SCOPE" != staging || "$(single_container_id web "$WEB_PROJECT_NAME")" == "$PROD_WEB_ID" ]]
}

web_rollback() {
  local code="$1" restored
  trap - EXIT INT TERM
  set +e
  if [[ "$RECOVERY_ENABLED" == true && -n "$OLD_ID" ]]; then
    if recovery_restore && restored="$(single_container_id "$SERVICE" "$PROJECT_NAME")" &&
      wait_healthy "$restored" "$WEB_WAIT" && web_protected && article_routes_ok "$restored" &&
      { if [[ "$SCOPE" == staging ]]; then safe_staging_aliases "$restored"; else web_path_ok "$restored" /favicon-eth.png; fi; } &&
      recovery_restored; then
      log 'web rollback succeeded from verified snapshot; release remains failed and operator inputs were retained'
    else
      log 'URGENT: web configuration rollback failed'
    fi
  elif [[ -n "$OLD_IMAGE" ]]; then
    SIGNING_SECRET="${OLD_SECRET:-}"
    # Preserve the prior secret; use the configured site URL as before.
    if [[ "$(image_id "$OLD_IMAGE")" == "$OLD_IMAGE_ID" ]] &&
      compose "$OLD_TAG" up --detach --no-build --pull never --no-deps "$SERVICE"; then
      restored="$(optional_container_id "$SERVICE" "$PROJECT_NAME")"
      if [[ -n "$restored" ]] && runtime_image_is "$restored" "$OLD_IMAGE_ID" && wait_healthy "$restored" "$WEB_WAIT" && web_protected &&
        { if [[ "$SCOPE" == staging ]]; then safe_staging_aliases "$restored"; else web_path_ok "$restored" /favicon-eth.png && article_routes_ok "$restored"; fi; }; then
        log 'web rollback succeeded; release remains failed'
        exit "$code"
      fi
    fi
    log 'URGENT: web rollback failed'
  else
    compose "$TAG" stop "$SERVICE" && compose "$TAG" rm --force --stop "$SERVICE" && recovery_bootstrap_cleaned ||
      log 'URGENT: web bootstrap cleanup failed'
  fi
  exit "$code"
}

release_web() {
  docker network inspect "eth-cms-${SCOPE}_egress" >/dev/null || fail 'article API network missing; release CMS/API first'
  TUNNEL_ID="$(single_container_id cloudflared "$TUNNEL_PROJECT_NAME")"
  WEB_WAIT=150
  if [[ "$SCOPE" == staging ]]; then
    WEB_WAIT=180
    PROD_WEB_ID="$(single_container_id web "$WEB_PROJECT_NAME")"
    wait_healthy "$PROD_WEB_ID" 180 || fail 'production web is unhealthy'
    local legacy
    legacy="$(docker ps --all --quiet --filter "label=com.docker.compose.project=$PROJECT_NAME" --filter 'label=com.docker.compose.service=web')"
    [[ -z "$legacy" ]] || fail 'legacy staging service web must be removed before release'
  fi
  OLD_ID="$(optional_container_id "$SERVICE" "$PROJECT_NAME")" OLD_IMAGE=''
  if [[ "$SCOPE" == production ]]; then
    [[ -n "$OLD_ID" ]] || fail 'existing production web is required'
  fi
  if [[ -n "$OLD_ID" && "$RECOVERY_ENABLED" != true ]]; then
    wait_healthy "$OLD_ID" "$WEB_WAIT" || fail 'existing web is unhealthy'
    OLD_IMAGE="$(docker inspect --format '{{.Config.Image}}' "$OLD_ID")"
    OLD_TAG="${OLD_IMAGE#*:}"
    [[ "$OLD_IMAGE" == "${IMAGE_NAME}:"* && "$OLD_TAG" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || fail 'unexpected previous web image'
    OLD_IMAGE_ID="$(image_id "$OLD_IMAGE")"
    runtime_image_is "$OLD_ID" "$OLD_IMAGE_ID" || fail 'previous web artifact unavailable for rollback'
    if [[ "$SCOPE" == production ]]; then
      web_path_ok "$OLD_ID" /favicon-eth.png || fail 'existing web is not serving assets'
      local old_env
      old_env="$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$OLD_ID")"
      OLD_SECRET="$(sed -n 's/^NUXT_DUCKING_SIGNING_SECRET=//p' <<< "$old_env")"
      OLD_SITE="$(sed -n 's/^NUXT_PUBLIC_SITE_URL=//p' <<< "$old_env")"
      [[ -n "$OLD_SECRET" ]] || fail 'current web secret unavailable for rollback'
    fi
  fi
  prepare_worktree
  TAG="$(image_tag "$TARGET_SHA")"
  IMAGE="$IMAGE_NAME:$TAG"
  if [[ "$RECOVERY_ENABLED" != true && "$SCOPE" == production && "$OLD_IMAGE" == "$IMAGE" && "$OLD_SECRET" == "$SIGNING_SECRET" && "$OLD_SITE" == "$SITE_URL" ]] && revision_matches "$IMAGE" "$TARGET_SHA"; then
    local config_hash running_hash
    config_hash="$(compose "$TAG" config --hash web)"
    running_hash="$(docker inspect --format '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$OLD_ID")"
    if [[ "$config_hash" == "web $running_hash" ]] && article_runtime_matches "$OLD_ID"; then
      article_routes_ok "$OLD_ID" && web_protected || fail 'existing web probes or identity failed'
      log 'production web already deployed'
      return
    fi
  fi
  if ! revision_matches "$IMAGE" "$TARGET_SHA"; then
    local -a flags=()
    [[ "$SCOPE" != staging ]] || flags=(--build-arg NUXT_NOINDEX=true)
    build_with_capacity "${flags[@]}" --label "org.opencontainers.image.revision=$TARGET_SHA" --tag "$IMAGE" \
      --file "$RELEASE_DIR/apps/web/Dockerfile" "$RELEASE_DIR"
  fi
  revision_matches "$IMAGE" "$TARGET_SHA" || fail 'web image revision mismatch'
  IMAGE_ID="$(image_id "$IMAGE")"
  web_protected || fail 'protected containers changed before web swap'
  recovery_candidate_images "$IMAGE_ID"
  recovery_start
  trap 'web_rollback $?' EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  compose "$TAG" up --detach --no-build --pull never --no-deps --force-recreate "$SERVICE"
  local new
  new="$(single_container_id "$SERVICE" "$PROJECT_NAME")"
  runtime_image_is "$new" "$IMAGE_ID" && wait_healthy "$new" "$WEB_WAIT" || fail 'web runtime image or health mismatch'
  if [[ "$SCOPE" == staging ]]; then
    safe_staging_aliases "$new" || fail 'invalid staging tunnel aliases'
  else
    web_path_ok "$new" /favicon-eth.png || fail 'new web is not serving assets'
  fi
  article_runtime_matches "$new" && article_routes_ok "$new" || fail 'web article runtime or probes failed'
  web_protected || fail 'protected containers changed during web swap'
  recovery_accept
  trap - EXIT INT TERM
  log "deployed source=$TARGET_SHA image=$IMAGE_ID"
}
