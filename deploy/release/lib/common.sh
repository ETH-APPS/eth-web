root_file() {
  [[ -f "$1" && ! -L "$1" && "$(stat -c '%U:%G %a %h' "$1")" == "root:root $2 1" ]] || fail "${3:-unsafe or missing file}: $1"
}

configure() {
  local scope="$2"
  case "$1/$scope" in
    cms/staging|cms/production)
      PROFILE=cms PROJECT_NAME="eth-cms-$scope" COMPOSE_PATH="/etc/eth-cms/$scope/cms.compose.yaml"
      if [[ "$scope" == production ]]; then CMS_CONTAINER_PREFIX=eth-prod; else CMS_CONTAINER_PREFIX=eth-staging; fi
      POSTGRES_ENV_PATH="/etc/eth-cms/$scope/postgres.env"
      API_ENV_PATH="/etc/eth-cms/$scope/api.env" CMS_ENV_PATH="/etc/eth-cms/$scope/cms.env"
      CMS_NETWORK_ALIAS="cms-$scope" RELEASE_ROOT="/var/lib/eth-cms-deploy/$scope/releases" ;;
    web/staging)
      PROFILE=web-staging PROJECT_NAME=eth-web-staging SERVICE=staging-web IMAGE_NAME=eth-web-staging
      COMPOSE_PATH=/etc/eth-web/staging/web.compose.yaml RELEASE_ROOT=/var/lib/eth-web-staging-deploy/releases ;;
    web/production)
      PROFILE=web-production PROJECT_NAME=eth-web SERVICE=web IMAGE_NAME=eth-web-web
      COMPOSE_PATH=/etc/eth-web/web.compose.yaml RELEASE_ROOT=/var/lib/eth-web-deploy/releases ;;
    crm/staging|crm/production)
      PROFILE="crm-$scope" PROJECT_NAME="eth-crm-$scope" SERVICE="crm-$scope"
      CRM_API_NETWORK="eth-cms-${scope}_egress"
      COMPOSE_PATH="/etc/eth-crm/$scope/crm.compose.yaml" RELEASE_ROOT="/var/lib/eth-crm-deploy/$scope/releases" ;;
    *) fail 'invalid component/environment' ;;
  esac
}

compose() (
  local tag="$1"; shift
  # Use shell assignments/exports, not `env KEY=secret ...` (visible in argv).
  local HOME=/root COMPOSE_IGNORE_ORPHANS=true IMAGE_TAG="$tag"
  export HOME COMPOSE_IGNORE_ORPHANS IMAGE_TAG
  case "$PROFILE" in
    cms) export POSTGRES_ENV_FILE="$POSTGRES_ENV_PATH" API_ENV_FILE="$API_ENV_PATH" CMS_ENV_FILE="$CMS_ENV_PATH" CMS_NETWORK_ALIAS CMS_CONTAINER_PREFIX ;;
    web-staging) export WEB_STAGING_ENV_FILE=/etc/eth-web/staging/ducking.env ARTICLE_NETWORK=eth-cms-staging_egress ;;
    web-production) export ARTICLE_NETWORK=eth-cms-production_egress NUXT_PUBLIC_SITE_URL="${SITE_URL:?}" NUXT_DUCKING_SIGNING_SECRET="${SIGNING_SECRET:?}" ;;
    crm-staging|crm-production) export CRM_STAGING_ENV_FILE=/etc/eth-crm/staging/crm.env CRM_PRODUCTION_ENV_FILE=/etc/eth-crm/production/crm.env ;;
    *) fail 'invalid Compose profile' ;;
  esac
  if [[ "${RECOVERY_ENABLED:-false}" == true || "$PROFILE" == crm-* ]]; then exec 2>/dev/null; fi
  docker compose --project-name "$PROJECT_NAME" --profile "$PROFILE" --env-file /dev/null \
    --file "${COMPOSE_INPUT:-$BUNDLE/compose.yaml}" "$@"
)

verify_compose_target() {
  local dir="${1%/*}"
  while [[ "$dir" != /etc ]]; do
    [[ -d "$dir" && ! -L "$dir" && "$(stat -c '%u:%g %a' "$dir")" =~ ^0:0\ (700|750|755)$ ]] || fail "unsafe Compose directory: $dir"
    dir="${dir%/*}"
  done
  root_file "$1" 644
}

recovery_init() {
  RECOVERY_ENABLED=false
  declare -gA RECOVERY_ATTEMPTS=()
  local flag=/etc/eth-release/config-recovery-enabled
  [[ -e "$flag" || -L "$flag" || -L /etc/eth-release ]] || return 0
  local dir
  for dir in / /etc /etc/eth-release /var /var/lib "$STATE_ROOT"; do
    [[ -d "$dir" && ! -L "$dir" && "$(stat -c '%u:%g %a' "$dir")" =~ ^0:0\ (700|750|755)$ ]] || fail 'unsafe recovery parent'
  done
  root_file "$flag" 600
  cmp -s "$flag" <(printf 'enabled\n') || fail 'invalid configuration recovery flag'
  [[ -x /usr/bin/python3 ]] || fail 'configuration recovery requires Python 3'
  RECOVERY_ENABLED=true
}

recovery_prepare() {
  local attempt origin
  attempt="$(recovery_engine allocate)" || fail 'cannot allocate configuration recovery attempt'
  RECOVERY_ATTEMPTS[$component]="$attempt"
  # config JSON uses Compose's dollar-escaped representation, not shell dotenv.
  recovery_resolved candidate "$attempt" || fail 'cannot freeze candidate configuration'
  origin="$(recovery_engine origin "$attempt")" || fail 'cannot identify baseline configuration source'
  if [[ "$origin" == current ]]; then
    recovery_engine capture "$attempt" || fail 'baseline configuration is not reproducible'
    return
  fi
  local previous='' marker="$STATE_ROOT/$component-$SCOPE/last-successful-sha"
  if [[ -f "$marker" && ! -L "$marker" && "$(stat -c '%u:%g %h' "$marker")" == '0:0 1' ]]; then
    IFS= read -r previous < "$marker" || previous=''
  fi
  local old_bundle="$STATE_ROOT/stack-$SCOPE/v2-$previous"
  if [[ "$previous" =~ ^[0-9a-f]{40}$ && -d "$old_bundle" && ! -L "$old_bundle" && ! -L "${old_bundle%/*}" &&
        -f "$old_bundle/compose.yaml" && ! -L "$old_bundle/compose.yaml" &&
        "$(stat -c '%u:%g %a %h' "$old_bundle/compose.yaml")" == '0:0 644 1' ]]; then
    local checksum
    checksum="$(sha256sum -- "$old_bundle/compose.yaml")"
    if [[ -f "$old_bundle/SHA256SUMS" && ! -L "$old_bundle/SHA256SUMS" &&
          "$(stat -c '%u:%g %a %h' "$old_bundle/SHA256SUMS")" == '0:0 644 1' ]] &&
       grep -Fqx -- "${checksum%% *}  compose.yaml" "$old_bundle/SHA256SUMS"; then
      (COMPOSE_INPUT="$old_bundle/compose.yaml"; recovery_resolved template "$attempt" bundle) || log 'previous bundle model could not be resolved'
    fi
  fi
  (COMPOSE_INPUT="$COMPOSE_PATH"; recovery_resolved template "$attempt" local) || log 'previous local model could not be resolved'
  recovery_engine capture "$attempt" || fail 'baseline configuration is not reproducible'
}

recovery_resolved() {
  (compose "$TARGET_SHA" config --no-env-resolution --format json | recovery_engine inputs) &&
    (compose "$TARGET_SHA" config --format json | recovery_engine "$@")
}

recovery_candidate_images() {
  [[ "${RECOVERY_ENABLED:-false}" == true ]] || return 0
  recovery_engine images "${RECOVERY_ATTEMPTS[$component]}" "$@" || fail 'candidate image configuration requires maintenance'
}

recovery_predecessor() {
  recovery_engine predecessor "${RECOVERY_ATTEMPTS[$component]}"
}

recovery_guard() {
  [[ "${RECOVERY_ENABLED:-false}" == true ]] || return 0
  recovery_resolved guard "${RECOVERY_ATTEMPTS[$component]}" ||
    fail 'configuration recovery pre-swap guard failed'
}

recovery_start() {
  [[ "${RECOVERY_ENABLED:-false}" == true ]] || return 0
  recovery_guard
  recovery_engine start "${RECOVERY_ATTEMPTS[$component]}" || fail 'could not record configuration recovery swap'
}

recovery_accept() {
  [[ "${RECOVERY_ENABLED:-false}" == true ]] || return 0
  recovery_engine accept "${RECOVERY_ATTEMPTS[$component]}" || fail 'could not record verified candidate runtime'
}

recovery_restore() {
  recovery_engine replay "${RECOVERY_ATTEMPTS[$component]}"
}

recovery_restored() {
  recovery_engine restored "${RECOVERY_ATTEMPTS[$component]}"
}

recovery_bootstrap_cleaned() {
  [[ "${RECOVERY_ENABLED:-false}" != true ]] || recovery_engine cleaned "${RECOVERY_ATTEMPTS[$component]}"
}

# Allow an artifact pinned by ID after a verified configuration replay.
artifact_ref_matches() {
  local ref
  ref="$(docker inspect --format '{{.Config.Image}}' "$1")" || return 1
  [[ "$ref" == "$2" || "$ref" == "$3" ]]
}

recovery_engine() {
  # Keep code in the allowlisted bundle and JSON on stdin. Avoid 3<&0, which
  # can crash Bash 5.2 in command substitutions when the shell reads via -s.
  /usr/bin/python3 -I /dev/fd/3 "$STATE_ROOT" "$SCOPE" "$component" "$PROJECT_NAME" "$TARGET_SHA" "$@" 3<<'PY'
import hashlib
import json
import os
import pathlib
import re
import secrets
import stat
import subprocess
import sys
from decimal import Decimal
from urllib.parse import urlsplit

root, scope, component, project, sha, action, *args = sys.argv[1:]
services, expected_project = {
    'cms': (('api', 'cms'), f'eth-cms-{scope}'),
    'web': (('staging-web',), 'eth-web-staging') if scope == 'staging' else (('web',), 'eth-web'),
    'crm': ((f'crm-{scope}',), f'eth-crm-{scope}'),
}[component]
HEX = r'[0-9a-f]{64}'
IMAGE = r'sha256:' + HEX
SHA = r'[0-9a-f]{40}'
ATTEMPT = r'[0-9a-f]{32}'
KEY = r'[A-Za-z_][A-Za-z0-9_]*'
base = pathlib.Path(root) / 'config-recovery' / scope / component
identity = dict(version=1, scope=scope, component=component, project=project, services=list(services))
env = dict(PATH=os.environ['PATH'], HOME='/root', COMPOSE_IGNORE_ORPHANS='true')
os.umask(0o077)


class Rejected(Exception):
    pass


def require(condition, message='unsupported or mismatched recovery configuration'):
    if not condition:
        raise Rejected(message)


def exists(path):
    return os.path.lexists(path)


def private(path, directory=False):
    info = path.lstat()
    require(info.st_uid == info.st_gid == 0 and stat.S_IMODE(info.st_mode) == (0o700 if directory else 0o600)
            and (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode) and info.st_nlink == 1),
            'unsafe recovery path')


def parents():
    for path in (base.parents[1], base.parent, base):
        if not exists(path):
            path.mkdir(mode=0o700)
        private(path, directory=True)


def save(path, value):
    tmp = path.parent / ('.write-' + secrets.token_hex(16))
    with tmp.open('x', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=True, sort_keys=True)
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)
    sync(path.parent)


def sync(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def read(path):
    private(path)
    return json.loads(path.read_bytes())


def checked_id(value, pattern):
    require(isinstance(value, str) and re.fullmatch(pattern, value), 'invalid recovery identity')
    return value


def docker(*argv):
    result = subprocess.run(['docker', *argv], env=env, stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=False)
    require(result.returncode == 0, 'Docker or Compose recovery operation failed')
    return result.stdout


def inspect(kind, ident):
    data = json.loads(docker(*(['inspect', '--type', kind] if kind != 'image' else ['image', 'inspect']), ident))
    require(len(data) == 1)
    return data[0]


def runtime(service, allow_absent=False):
    ids = docker('ps', '--all', '--no-trunc', '--quiet', '--filter', 'label=com.docker.compose.project=' + project,
                 '--filter', 'label=com.docker.compose.service=' + service).decode().splitlines()
    if not ids and allow_absent:
        return None
    require(len(ids) == 1, 'missing or ambiguous application container')
    ident = checked_id(ids[0], HEX)
    item = inspect('container', ident)
    require(item['Id'] == ident and item['State']['Status'] == 'running')
    return item


def environment(entries):
    result = {}
    for entry in entries or []:
        key, sep, value = entry.partition('=')
        require(sep and re.fullmatch(KEY, key) and key not in result and '\0' not in value)
        result[key] = value
    return result


def strings(values):
    require(isinstance(values, dict))
    require(all(re.fullmatch(KEY, k) and isinstance(v, str) and '\0' not in v for k, v in values.items()))
    return values


def model_env(service):
    # Compose config JSON escapes dollars so its output can be loaded again.
    return {k: v.replace('$$', '$') for k, v in strings(service.get('environment', {})).items()}


CRM_KEYS = {'NUXT_API_BASE_URL', 'NUXT_CRM_ORIGIN', 'NUXT_APP_SECRET'}


def crm_mode(networks):
    if set(networks) == {'eth-web_default'}:
        return 'legacy'
    require(set(networks) == {'eth-web_default', f'eth-cms-{scope}_egress'},
            'CRM network is not allowed for environment')
    return 'login'


def crm_env(values, mode):
    if mode == 'legacy':
        require(not CRM_KEYS.intersection(values), 'legacy CRM must not have login environment')
        return
    origin = 'crm' if scope == 'production' else 'crm-staging'
    require(values.get('NUXT_API_BASE_URL') == 'http://api:3001', 'invalid CRM API URL')
    require(values.get('NUXT_CRM_ORIGIN') == f'https://{origin}.ethcargoindo.com', 'invalid CRM origin')
    secret = values.get('NUXT_APP_SECRET', '')
    require(len(secret.strip()) >= 32, 'CRM session secret must contain at least 32 characters after trimming')


def crm_transition(old_mode, image_id):
    if component != 'crm' or old_mode != 'legacy':
        return False
    path = pathlib.Path(f'/etc/eth-crm/{scope}/login-transition.approved')
    if not exists(path):
        return False
    private_env_path(path)
    require(path.read_bytes() == f'{sha} {checked_id(image_id, IMAGE)}\n'.encode(),
            'CRM login transition approval does not match source and legacy image')
    return True


API_PREFIXES = {
    'SPACES_AVATAR_PREFIX': f'avatars/{scope}',
    'SPACES_REMITTANCE_PREFIX': f'remittance/{scope}',
    'SPACES_REMITTANCE_LOGO_PREFIX': f'remittance-provider-logos/{scope}',
}
GOOGLE_AUDIENCE = 'GOOGLE_WEB_CLIENT_ID'
API_ONLY_KEYS = (set(API_PREFIXES) - {'SPACES_AVATAR_PREFIX'}) | {GOOGLE_AUDIENCE}


def api_nonsecret(values):
    # Missing keys are valid for older images/snapshots. Never normalize or
    # rewrite values: replay must preserve the exact effective environment.
    for key, expected in API_PREFIXES.items():
        require(key not in values or values[key] == expected,
                'object prefix requires maintenance: ' + key)
    # The API passes this literal audience to verifyIdToken. Accept the Web
    # OAuth client ID shape used by the app and its fixtures, not a URL/list.
    require(GOOGLE_AUDIENCE not in values or re.fullmatch(r'[A-Za-z0-9_-]+\.apps\.googleusercontent\.com', values[GOOGLE_AUDIENCE]),
            'Google Web OAuth audience requires maintenance: ' + GOOGLE_AUDIENCE)


def candidate_api_config(values, service):
    if service == 'api':
        api_nonsecret(values)
    else:
        for key in sorted(API_ONLY_KEYS.intersection(values)):
            raise Rejected('API-only environment key requires maintenance: ' + key)


def credentials(old, new, service, *, approve_crm_initial=False):
    # Explicit non-credential list only; unknown additions/removals/changes
    # require maintenance too. Database/credential-bearing URLs are not exempt.
    nonsecret = set('PATH NODE_VERSION YARN_VERSION NODE_ENV PORT NITRO_HOST NITRO_PORT LOG_FORMAT LOG_LEVEL LOG_HTTP_BODY RMB_RATE_DEPLOYMENT_ENV RMB_RATE_SCHEDULER_ENABLED'.split())
    if service == 'api':
        api_nonsecret(old)
        api_nonsecret(new)
        nonsecret |= set(API_PREFIXES) | {GOOGLE_AUDIENCE}
    if service in ('cms', 'web', 'staging-web'):
        nonsecret |= set('NUXT_API_BASE_URL NUXT_CMS_ORIGIN NUXT_PUBLIC_SITE_URL NUXT_PUBLIC_GLOSSARY_ENABLED NUXT_PUBLIC_DUCKING_RECAPTCHA_SITE_KEY NUXT_NOINDEX'.split())
        for key in ('NUXT_API_BASE_URL', 'NUXT_CMS_ORIGIN', 'NUXT_PUBLIC_SITE_URL'):
            for value in (old.get(key), new.get(key)):
                if value is not None:
                    url = urlsplit(value)
                    require(url.scheme in ('http', 'https') and url.hostname and url.username is None and url.password is None
                            and not url.query and not url.fragment and url.path in ('', '/'), 'URL requires separate maintenance: ' + key)
    if service == f'crm-{scope}':
        crm_env(old, 'login' if CRM_KEYS.intersection(old) else 'legacy')
        crm_env(new, 'login')
        nonsecret |= CRM_KEYS - {'NUXT_APP_SECRET'}
        if approve_crm_initial and not CRM_KEYS.intersection(old):
            nonsecret.add('NUXT_APP_SECRET')
    for key in sorted(set(old) | set(new)):
        if old.get(key) != new.get(key) and key not in nonsecret:
            raise Rejected('credential or unclassified environment change requires maintenance: ' + checked_id(key, KEY))


def network_rules(service, mode=None):
    internal, egress, gateway = f'eth-cms-{scope}_internal', f'eth-cms-{scope}_egress', 'eth-web_default'
    if service == 'api':
        return {internal: set(), egress: set()}
    if service == 'cms':
        return {internal: set(), gateway: {f'cms-{scope}'}}
    if service in ('web', 'staging-web'):
        return {egress: set(), gateway: {'web-staging' if service == 'staging-web' else service}}
    return {gateway: {service}, **({egress: set()} if mode == 'login' else {})}


def network_model(model, service):
    result = {}
    attached = model['services'][service]['networks']
    mode = crm_mode([model['networks'][key]['name'] for key in attached]) if component == 'crm' else None
    rules = network_rules(service, mode)
    for key, options in attached.items():
        network = model['networks'][key]['name']
        options = options or {}
        require(set(options) <= {'aliases'} and network in rules and network not in result)
        aliases = options.get('aliases', [])
        require(set(aliases) <= rules[network] and len(aliases) == len(set(aliases)))
        if (service in ('staging-web', 'cms') or component == 'crm') and network == 'eth-web_default':
            require(set(aliases) == rules[network])
        result[network] = (key, sorted(aliases))
    require(set(result) == set(rules), 'network is not allowed for component/environment')
    return result


def duration(value):
    units = {'ns': 1, 'us': 1000, 'µs': 1000, 'ms': 1000000, 's': 1000000000, 'm': 60000000000, 'h': 3600000000000}
    expr = r'([0-9]+(?:\.[0-9]+)?)(ns|us|µs|ms|s|m|h)'
    require(isinstance(value, str) and re.fullmatch('(?:' + expr + ')+', value))
    return int(sum(Decimal(number) * units[unit] for number, unit in re.findall(expr, value)))


def approved_name(service):
    suffix = {'staging-web': 'web', 'crm-production': 'crm', 'crm-staging': 'crm'}.get(service, service)
    return f"eth-{'prod' if scope == 'production' else 'staging'}-{suffix}-1"


def validate_name(data, name):
    require('container_name' not in data or data['container_name'] == approved_name(name),
            'container name is not allowed for component/environment')


def service_model(model, name, frozen=False):
    data = model['services'][name]
    allowed = {'image', 'environment', 'healthcheck', 'logging', 'networks', 'restart', 'command', 'entrypoint', 'container_name'}
    require(set(data) <= allowed | (set() if frozen else {'profiles', 'depends_on'}))
    validate_name(data, name)
    require(data.get('command') is None and data.get('entrypoint') is None)
    require(data['restart'] in ('unless-stopped', 'always', 'no'))
    health = data['healthcheck']
    require(set(health) <= {'test', 'interval', 'timeout', 'start_period', 'start_interval', 'retries'})
    require(isinstance(health['test'], list) and health['test'][:3] == ['CMD', 'node', '-e'] and len(health['test']) == 4)
    require(re.fullmatch(r"fetch\('http://127\.0\.0\.1:(?:3000/api/health|3001/health)'\)\.then\(r=>process\.exit\(r\.ok\?0:1\)\)\.catch\(\(\)=>process\.exit\(1\)\)", health['test'][3]))
    log = data['logging']
    require(set(log) == {'driver', 'options'} and log['driver'] == 'json-file' and set(log['options']) == {'max-size', 'max-file'})
    require(all(isinstance(v, str) and re.fullmatch(r'[0-9]+[kmg]?', v) for v in log['options'].values()))
    networks = network_model(model, name)
    model_env(data)
    if component == 'crm':
        crm_env(model_env(data), crm_mode(networks))
    return data


def match(model, name, live, image):
    data = service_model(model, name)
    config, host = live['Config'], live['HostConfig']
    defaults = image['Config']
    expected = environment(defaults.get('Env')) | model_env(data)
    require(environment(config['Env']) == expected, 'effective environment does not match the old model')
    for key in ('Cmd', 'Entrypoint', 'User', 'WorkingDir', 'ExposedPorts', 'StopSignal', 'StopTimeout', 'Volumes'):
        require(config.get(key) == defaults.get(key) or not config.get(key) and not defaults.get(key), 'runtime image default differs: ' + key)
    require(not config.get('Volumes') and not live.get('Mounts'))
    for key in ('OpenStdin', 'StdinOnce', 'Tty', 'Domainname'):
        require(not config.get(key))
    health = data['healthcheck']
    actual = config['Healthcheck']
    require(actual['Test'] == [s.replace('$$', '$') for s in health['test']], 'health command differs')
    for key, attr in (('interval', 'Interval'), ('timeout', 'Timeout'), ('start_period', 'StartPeriod'), ('start_interval', 'StartInterval')):
        require((duration(health[key]) if key in health else (defaults.get('Healthcheck') or {}).get(attr, 0)) == actual.get(attr, 0), 'health timing differs: ' + key)
    require(health.get('retries', (defaults.get('Healthcheck') or {}).get('Retries', 0)) == actual.get('Retries', 0))
    require(host['RestartPolicy'] == {'Name': data['restart'], 'MaximumRetryCount': 0}, 'restart policy differs')
    require(host['LogConfig'] == {'Type': data['logging']['driver'], 'Config': data['logging']['options']}, 'logging policy differs')
    # No host bindings, volume, resource, device, namespace or privilege overrides.
    daemon_fields = {'ConsoleSize', 'ShmSize', 'MaskedPaths', 'ReadonlyPaths', 'CgroupnsMode', 'IpcMode', 'Runtime',
                     'NetworkMode', 'RestartPolicy', 'LogConfig', 'MemorySwappiness', 'PidsLimit', 'Init'}
    require(all(not v for k, v in host.items() if k not in daemon_fields), 'unsupported host configuration')
    require(host.get('Runtime') in ('runc', '') and host.get('IpcMode') in ('private', '') and host.get('CgroupnsMode') in ('private', '')
            and host.get('MemorySwappiness') is None and not host.get('PidsLimit') and not host.get('Init')
            and bool(host.get('MaskedPaths')) and bool(host.get('ReadonlyPaths')), 'unsupported daemon defaults')
    labels = config['Labels']
    require(labels['com.docker.compose.project'] == project and labels['com.docker.compose.service'] == name
            and labels['com.docker.compose.oneoff'].lower() == 'false')
    require({k: v for k, v in labels.items() if not k.startswith('com.docker.compose.')} == (defaults.get('Labels') or {}), 'runtime application labels differ')
    # Version 1 snapshots without container_name must replay Compose's old name.
    # A name from one generation cannot satisfy the other generation's model.
    expected_name = data.get('container_name', f'{project}-{name}-1')
    require(live['Name'] == '/' + expected_name)
    require(config.get('Hostname') in (expected_name, live['Id'][:12]))
    networks = network_model(model, name)
    actual_networks = live['NetworkSettings']['Networks']
    require(set(networks) == set(actual_networks) and host['NetworkMode'] in actual_networks, 'runtime networks differ')
    ids = {}
    for network, (_, aliases) in networks.items():
        endpoint = actual_networks[network]
        require(set(endpoint.get('Aliases') or []) == {expected_name, name, *aliases} and not endpoint.get('IPAMConfig')
                and not endpoint.get('Links') and not endpoint.get('DriverOpts') and not endpoint.get('GwPriority'), 'runtime network aliases or options differ')
        ids[network] = checked_id(endpoint['NetworkID'], HEX)
        require(inspect('network', network)['Id'] == ids[network], 'network identity changed')
    return ids


def projection(model):
    require(model['name'] == project)
    result = {'name': project, 'services': {}, 'networks': {}}
    for name in services:
        data = service_model(model, name)
        result['services'][name] = {k: v for k, v in data.items() if k not in ('profiles', 'depends_on', 'command', 'entrypoint')}
        for network, (key, _) in network_model(model, name).items():
            # Existing networks only: replay must never create or change one.
            result['networks'][key] = dict(name=network, external=True)
    return result


def candidate(model):
    result = projection(model)
    for name in services:
        repo = {'api': 'eth-cms-api', 'cms': 'eth-cms-web', 'web': 'eth-web-web', 'staging-web': 'eth-web-staging'}.get(name, 'eth-crm')
        require(model['services'][name]['image'] == repo + ':' + sha)
        candidate_api_config(model_env(model['services'][name]), name)
        if component == 'crm':
            require(crm_mode(network_model(model, name)) == 'login', 'CRM candidate must use login configuration')
            require(set(model_env(model['services'][name])) == CRM_KEYS, 'unexpected CRM environment key')
    db = None
    if component == 'cms':
        postgres, migrate = (model['services'][name] for name in ('postgres', 'migrate'))
        validate_name(postgres, 'postgres')
        require('container_name' not in migrate, 'migration must not have a fixed container name')
        require(migrate['image'] == 'eth-cms-api-migrate:' + sha and model_env(migrate) == model_env(model['services']['api']))
        require(postgres['image'] == 'postgres:17-bookworm')
        db = model_env(postgres)
        candidate_api_config(db, 'postgres')
        require(all(db.get(key) for key in ('POSTGRES_DB', 'POSTGRES_USER', 'POSTGRES_PASSWORD')))
    return dict(model=result, db=db)


def check_db(desired, has_apps):
    if component != 'cms':
        return None
    current = runtime('postgres', allow_absent=True)
    require(current or not has_apps, 'application pair has no running PostgreSQL baseline')
    if current:
        # PostgreSQL is not part of application replay. The operator may leave
        # its legacy name in place; identity checks are still against its ID.
        require(current['Name'] in (f'/{project}-postgres-1', '/' + approved_name('postgres')),
                'unexpected PostgreSQL container name')
        require(current['Config']['Image'] == 'postgres:17-bookworm')
        actual = environment(current['Config']['Env'])
        defaults = environment(inspect('image', checked_id(current['Image'], IMAGE))['Config'].get('Env'))
        credentials(actual, defaults | desired['db'], 'postgres')
        return current['Id']
    return None


def read_input():
    return json.load(sys.stdin.buffer)


def private_env_path(path):
    for parent in path.parents:
        info = parent.lstat()
        require(info.st_uid == info.st_gid == 0 and stat.S_ISDIR(info.st_mode)
                and stat.S_IMODE(info.st_mode) in (0o700, 0o750, 0o755), 'unsafe environment directory')
    private(path)


def validate_inputs(model):
    require(model['name'] == project)
    paths = {}
    if component == 'cms':
        folder = f'/etc/eth-cms/{scope}/'
        paths = {name: {folder + kind + '.env'} for name, kind in
                 (('api', 'api'), ('cms', 'cms'), ('migrate', 'api'), ('postgres', 'postgres'))}
    elif component == 'web':
        paths = {'web': {'/etc/eth-web/recaptcha.env'}} if scope == 'production' else {
            'staging-web': {'/etc/eth-web/staging/ducking.env', '/etc/eth-web/staging/recaptcha.env'}}
    elif component == 'crm':
        name = services[0]
        path = f'/etc/eth-crm/{scope}/crm.env'
        paths = {name: {path}}
        data = model['services'][name]
        mode = crm_mode(network_model(model, name))
        files = data.get('env_file', [])
        require((not files if mode == 'legacy' else files in ([{'path': path}], [{'path': path, 'required': True}])),
                'CRM environment file is outside recovery allowlist or not required')
    for name, data in model['services'].items():
        require(name in set(services) | set(paths), 'unexpected service in recovery profile')
        for entry in data.get('env_file', []):
            require(isinstance(entry, dict) and set(entry) <= {'path', 'required', 'format'})
            path = pathlib.Path(entry['path'])
            require(str(path) in paths.get(name, set()), 'environment file is outside recovery allowlist')
            if not exists(path) and entry.get('required') is False:
                continue
            private_env_path(path)


def package(folder, role):
    private(folder, directory=True)
    sub = folder / role
    private(sub, directory=True)
    require({p.name for p in sub.iterdir()} == {'compose.json', 'manifest.json'}, 'incomplete recovery package')
    manifest = read(sub / 'manifest.json')
    require(all(manifest.get(k) == v for k, v in identity.items()) and manifest['attempt'] == folder.name
            and manifest['role'] == role and manifest['status'] == 'captured', 'recovery package scope or identity differs')
    checked_id(manifest['sourceSha'], SHA)
    path = sub / 'compose.json'
    private(path)
    info = path.read_bytes()
    require(hashlib.sha256(info).hexdigest() == manifest['checksum'], 'recovery checksum differs')
    model = json.loads(info)
    entries = manifest['baseline']
    require(model['name'] == project and set(model) == {'name', 'services', 'networks'})
    require(set(entries) == set(model['services']) and set(entries) in (set(), set(services)))
    used_networks = set()
    for name, entry in entries.items():
        service_model(model, name, frozen=True)
        require(model['services'][name]['image'] == checked_id(entry['image'], IMAGE))
        checked_id(entry['container'], HEX)
        checked_id(entry['revision'], SHA)
        networks = network_model(model, name)
        require(set(entry['networks']) == set(networks))
        for net, (key, _) in networks.items():
            used_networks.add(key)
            require(model['networks'][key] == dict(name=net, external=True))
    require(set(model['networks']) == used_networks)
    if component == 'cms' and entries:
        require(entries['api']['revision'] == entries['cms']['revision'], 'API/CMS baseline revisions differ')
    return model, entries, path


def exact_image(ident, revision=None):
    image = inspect('image', checked_id(ident, IMAGE))
    require(image['Id'] == ident, 'exact recovery image is unavailable')
    found = checked_id(image['Config']['Labels']['org.opencontainers.image.revision'], SHA)
    require(revision is None or revision == found)
    return image, found


def fingerprint(item):
    # Compare additional daemon defaults on replay and detect drift in place;
    # exclude runtime-assigned IDs/IPs and Compose bookkeeping labels.
    config = dict(item['Config'])
    for key in ('Hostname', 'Image', 'Labels'):
        config.pop(key, None)
    config['Env'] = environment(config['Env'])
    host = dict(item['HostConfig'])
    for key in ('MaskedPaths', 'ReadonlyPaths'):
        host[key] = sorted(host.get(key) or [])
    data = json.dumps([config, host], sort_keys=True, ensure_ascii=True).encode()
    return hashlib.sha256(data).hexdigest()


def verify(model, entries, same_container=False):
    for name in services:
        item = runtime(name, allow_absent=True)
        if name not in entries:
            require(item is None, 'container appeared after configuration capture')
            continue
        entry = entries[name]
        require(item and item['Image'] == entry['image'] and (not same_container or item['Id'] == entry['container']), 'baseline container or image drifted')
        image, _ = exact_image(entry['image'], entry['revision'])
        require(match(model, name, item, image) == entry['networks'] and fingerprint(item) == entry['config'], 'runtime configuration drifted')


def freeze(folder, role, model, live):
    entries = {}
    model = json.loads(json.dumps(model))
    for name, item in live.items():
        image, revision = exact_image(item['Image'])
        net = match(model, name, item, image)
        model['services'][name]['image'] = item['Image']
        model['services'][name]['environment'] = {k: v.replace('$', '$$') for k, v in environment(item['Config']['Env']).items()}
        entries[name] = dict(container=item['Id'], image=item['Image'], revision=revision, networks=net, config=fingerprint(item))
    if component == 'cms' and entries:
        require(entries['api']['revision'] == entries['cms']['revision'], 'API/CMS baseline revisions differ')
    staging = folder / ('.capture-' + secrets.token_hex(16))
    staging.mkdir(mode=0o700)
    save(staging / 'compose.json', model)
    save(staging / 'manifest.json', dict(identity, attempt=folder.name, role=role, status='captured', sourceSha=sha,
         baseline=entries, checksum=hashlib.sha256((staging / 'compose.json').read_bytes()).hexdigest()))
    staging.rename(folder / role)
    sync(folder)
    return model, entries


def load_current():
    path = base / 'current.json'
    if not exists(path):
        return None
    pointer = read(path)
    role = pointer['role']
    require(role in ('snapshot', 'accepted'))
    return package(base / checked_id(pointer['attempt'], ATTEMPT), role)


def run():
    require(scope in ('staging', 'production') and project == expected_project and root == '/var/lib/eth-release')
    checked_id(sha, SHA)
    if action == 'inputs':
        validate_inputs(read_input())
        return
    if action == 'crm-preflight':
        require(component == 'crm')
        model = candidate(read_input())['model']
        # Without recovery, permit only a first install or an exactly matching
        # login baseline. Never cross the legacy/config boundary by tag alone.
        if args == ['false']:
            for name in services:
                item = runtime(name, allow_absent=True)
                if item:
                    image, _ = exact_image(item['Image'])
                    match(model, name, item, image)
        return
    if action == 'crm-runtime':
        require(component == 'crm')
        ident, mode = args
        name = services[0]
        item = runtime(name)
        require(item['Id'] == ident and mode in ('legacy', 'login'), 'unexpected CRM runtime identity')
        networks = item['NetworkSettings']['Networks']
        require(crm_mode(networks) == mode, 'unexpected CRM runtime network mode')
        container = item['Name'].removeprefix('/')
        require(container in (approved_name(name), f'{project}-{name}-1'), 'unexpected CRM runtime name')
        require(not item['HostConfig'].get('PortBindings') and not item['HostConfig'].get('PublishAllPorts'), 'CRM must not publish ports')
        for network, endpoint in networks.items():
            require(set(endpoint.get('Aliases') or ()) == {container, name}, 'unexpected CRM runtime aliases')
            live_network = inspect('network', network)
            require(live_network['Id'] == endpoint['NetworkID'], 'CRM runtime network identity differs')
            for peer_id in live_network.get('Containers', {}):
                if peer_id != ident:
                    peer = inspect('container', checked_id(peer_id, HEX))
                    aliases = peer['NetworkSettings']['Networks'][network].get('Aliases') or ()
                    require(not {container, name}.intersection([*aliases, peer['Name'].removeprefix('/')]),
                            'CRM runtime alias collides with another service')
        crm_env(environment(item['Config']['Env']), mode)
        return
    parents()
    journal = base / 'in-flight.json'
    if action == 'allocate':
        if exists(journal):
            read(journal)
            raise Rejected('incomplete previous swap requires operator review')
        attempt = secrets.token_hex(16)
        (base / attempt).mkdir(mode=0o700)
        print(attempt)
        return
    folder = base / checked_id(args[0], ATTEMPT)
    private(folder, directory=True)
    if action == 'origin':
        print('current' if exists(base / 'current.json') else 'template')
        return
    if action == 'candidate':
        save(folder / 'candidate.json', candidate(read_input()))
        return
    if action == 'template':
        require(args[1] in ('local', 'bundle'))
        save(folder / (args[1] + '.json'), projection(read_input()))
        return
    desired = read(folder / 'candidate.json')
    if action == 'capture':
        live = {name: item for name in services if (item := runtime(name, allow_absent=True)) is not None}
        require(not live or set(live) == set(services), 'partial API/CMS pair requires operator review')
        current = load_current()
        if current:
            model, entries, _ = current
            require(bool(live) == bool(entries))
            verify(model, entries)
        elif not live:
            model = dict(name=project, services={}, networks={})
        else:
            model = None
            for kind in ('bundle', 'local'):
                path = folder / (kind + '.json')
                if not exists(path):
                    continue
                proposed = read(path)
                try:
                    for name, item in live.items():
                        image, _ = exact_image(item['Image'])
                        # Compare the fixed image repository as well as the exact ID.
                        require(item['Config']['Image'].split(':')[0] == proposed['services'][name]['image'].split(':')[0], 'runtime image repository differs')
                        match(proposed, name, item, image)
                except Rejected as error:
                    print('configuration recovery: previous model rejected: ' + str(error), file=sys.stderr)
                    continue
                model = proposed
                break
            require(model is not None, 'no trusted model matches the running configuration')
        for name, item in live.items():
            image, _ = exact_image(item['Image'])
            require(item['State'].get('Health', {}).get('Status') == 'healthy', 'baseline application is not healthy')
            mode = crm_mode(network_model(model, name)) if component == 'crm' else None
            credentials(environment(item['Config']['Env']), environment(image['Config'].get('Env')) | model_env(desired['model']['services'][name]), name,
                        approve_crm_initial=crm_transition(mode, item['Image']))
        save(folder / 'db-baseline.json', check_db(desired, bool(live)))
        freeze(folder, 'snapshot', model, live)
        return
    model, entries, path = package(folder, 'snapshot')
    if action == 'predecessor':
        require(component in ('cms', 'crm'))
        verify(model, entries, same_container=True)
        if not entries:
            return
        entry = entries[services[0]]
        if component == 'crm':
            print(entry['image'], entry['revision'], crm_mode(network_model(model, services[0])))
        else:
            revision = entry['revision']
            tags = set()
            for name, repo in (('api', 'eth-cms-api'), ('cms', 'eth-cms-web')):
                image, _ = exact_image(entries[name]['image'], revision)
                for ref in image.get('RepoTags') or []:
                    family, _, tag = ref.rpartition(':')
                    if family == repo and re.fullmatch(r'[0-9a-f]{12,40}', tag) and revision.startswith(tag):
                        tags.add(tag)
            # An exact-ID replay still has a revision even if its tags were removed.
            print(min(tags, key=lambda tag: (len(tag), tag)) if tags else revision)
        return
    if action == 'images':
        require(len(args) == len(services) + (2 if component == 'cms' else 1))
        selected = dict(zip(services, args[1:]))
        if component == 'cms':
            migrate, _ = exact_image(args[-1])
            migration_env = environment(migrate['Config'].get('Env')) | model_env(desired['model']['services']['api'])
            api_nonsecret(migration_env)
            if 'api' in entries:
                credentials(model_env(model['services']['api']), migration_env, 'api')
        for name, ident in selected.items():
            image, _ = exact_image(ident)
            defaults = image['Config']
            require(not defaults.get('Volumes'), 'candidate image uses unsupported mounts')
            effective = environment(defaults.get('Env')) | model_env(desired['model']['services'][name])
            candidate_api_config(effective, name)
            if name in entries:
                mode = crm_mode(network_model(model, name)) if component == 'crm' else None
                credentials(model_env(model['services'][name]), effective, name,
                            approve_crm_initial=crm_transition(mode, entries[name]['image']))
        save(folder / 'images.json', selected)
        return
    if action in ('guard', 'start'):
        if action == 'guard':
            require(candidate(read_input()) == desired, 'candidate configuration changed after capture')
        require(not exists(journal), 'another swap is incomplete')
        verify(model, entries, same_container=True)
        db = check_db(desired, bool(entries))
        old_db = read(folder / 'db-baseline.json')
        require(old_db == db or old_db is None and not entries, 'PostgreSQL container changed after capture')
        if action == 'start':
            if component == 'crm' and entries:
                name = services[0]
                mode = crm_mode(network_model(model, name))
                require(mode != 'legacy' or crm_transition(mode, entries[name]['image']), 'CRM login transition requires maintenance approval')
            for ident in read(folder / 'images.json').values():
                exact_image(ident)
            save(journal, dict(attempt=folder.name, status='swap-started'))
        return
    require(read(journal)['attempt'] == folder.name, 'invalid recovery journal')
    if action == 'replay':
        require(entries and read(journal)['status'] == 'swap-started')
        save(journal, dict(attempt=folder.name, status='rollback-incomplete'))
        require(check_db(desired, True) == read(folder / 'db-baseline.json'), 'PostgreSQL container changed before rollback')
        for entry in entries.values():
            exact_image(entry['image'], entry['revision'])
            for name, ident in entry['networks'].items():
                require(inspect('network', name)['Id'] == ident, 'rollback network unavailable or changed')
        cmd = ('compose', '--project-name', project, '--env-file', '/dev/null', '--file', str(path))
        resolved = json.loads(docker(*cmd, 'config', '--format', 'json'))
        require(projection(resolved) == model, 'Compose replay did not preserve the saved configuration')
        docker(*cmd, 'up', '--detach', '--no-build', '--pull', 'never', '--no-deps', '--force-recreate', *services)
        verify(model, entries)
        return
    if action == 'restored':
        require(read(journal)['status'] == 'rollback-incomplete')
        verify(model, entries)
        require(check_db(desired, True) == read(folder / 'db-baseline.json'), 'PostgreSQL container changed during rollback')
        role = 'snapshot'
    elif action == 'cleaned':
        require(not entries)
        verify(model, entries)
        role = None
    elif action == 'accept':
        require(read(journal)['status'] == 'swap-started')
        live = {name: runtime(name) for name in services}
        require({name: item['Image'] for name, item in live.items()} == read(folder / 'images.json'), 'candidate image changed during swap')
        freeze(folder, 'accepted', desired['model'], live)
        role = 'accepted'
    else:
        raise Rejected('unknown recovery operation')
    if role:
        save(base / 'current.json', dict(attempt=folder.name, role=role))
    save(folder / 'result.json', dict(status=action))
    journal.unlink()
    sync(base)


try:
    run()
except Rejected as error:
    print('configuration recovery: ' + str(error), file=sys.stderr)
    sys.exit(1)
except Exception:
    # JSON/OS/Docker errors can contain private strings or paths. Never print them.
    print('configuration recovery: invalid, incomplete or unreadable recovery input', file=sys.stderr)
    sys.exit(1)
PY
}

sync_compose() {
  verify_compose_target "$COMPOSE_PATH"
  # Production v1 reads the staging CMS file without profiles.
  if [[ "$PROFILE/$SCOPE" == cms/staging ]]; then
    return 0
  fi
  if ! cmp -s "$COMPOSE_PATH" "$BUNDLE/compose.yaml"; then
    local backup temp
    backup="$(mktemp "${BUNDLE%/*}/compose-before-${component}.XXXXXXXX")"
    cp -p -- "$COMPOSE_PATH" "$backup"
    temp="$(mktemp "${COMPOSE_PATH%/*}/.release-compose.XXXXXXXX")"
    install -o root -g root -m 0644 "$BUNDLE/compose.yaml" "$temp"
    mv -fT -- "$temp" "$COMPOSE_PATH"
    log "synchronized Compose; previous config: $backup"
  fi
  COMPOSE_INPUT="$COMPOSE_PATH"
}

mark_success() {
  local dir="$STATE_ROOT/$1-$SCOPE" temp
  if [[ ! -e "$dir" && ! -L "$dir" ]]; then install -d -o root -g root -m 0750 "$dir"; fi
  [[ -d "$dir" && ! -L "$dir" && "$(stat -c '%u:%g %a' "$dir")" == '0:0 750' ]] || fail "unsafe marker directory: $dir"
  temp="$(mktemp "$dir/.success.XXXXXXXX")"
  printf '%s\n' "$TARGET_SHA" > "$temp"
  mv -fT -- "$temp" "$dir/last-successful-sha"
}

prepare_worktree() {
  RELEASE_DIR="$RELEASE_ROOT/$TARGET_SHA"
  [[ ! -L "$RELEASE_ROOT" && ! -L "$RELEASE_DIR" ]] || fail 'unsafe release worktree'
  install -d -o ethapps -g ethapps -m 0750 "$RELEASE_ROOT"
  if [[ ! -e "$RELEASE_DIR" ]]; then
    git_as_ethapps "$REPO_DIR" worktree add --detach "$RELEASE_DIR" "$TARGET_SHA"
  fi
  [[ -d "$RELEASE_DIR" && -f "$RELEASE_DIR/.git" && ! -L "$RELEASE_DIR/.git" ]] || fail 'unsafe release worktree'
  [[ "$(git_as_ethapps "$RELEASE_DIR" rev-parse --verify HEAD)" == "$TARGET_SHA" ]] || fail 'release worktree SHA mismatch'
  local status
  status="$(git_as_ethapps "$RELEASE_DIR" status --porcelain --untracked-files=all)"
  [[ -z "$status" ]] || fail 'release worktree dirty'
}

artifact_tree() {
  local sha="$1" target_tree tree
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || fail 'invalid staging artifact revision'
  [[ "$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${sha}^{commit}")" == "$sha" ]] || fail 'staging artifact source commit is unavailable'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$sha" refs/remotes/origin/staging || fail 'artifact is outside staging history'
  git_as_ethapps "$REPO_DIR" merge-base --is-ancestor "$sha" "$TARGET_SHA" || fail 'artifact is outside production history'
  target_tree="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${TARGET_SHA}^{tree}")"
  tree="$(git_as_ethapps "$REPO_DIR" rev-parse --verify "${sha}^{tree}")"
  [[ "$tree" =~ ^[0-9a-f]{40}$ && "$tree" == "$target_tree" ]] || fail 'production source tree differs from tested staging artifact'
  printf '%s\n' "$tree"
}

image_tag() {
  local tag
  tag="$(git_as_ethapps "$REPO_DIR" rev-parse --short=12 "$1")"
  [[ "$tag" =~ ^[0-9a-f]{12,40}$ ]] || fail 'invalid image tag'
  printf '%s\n' "$tag"
}

image_id() {
  local id
  id="$(docker image inspect --format '{{.Id}}' "$1")"
  [[ "$id" =~ ^sha256:[0-9a-f]{64}$ ]] || fail "invalid image ID: $1"
  printf '%s\n' "$id"
}

runtime_image_is() { [[ "$(docker inspect --format '{{.Image}}' "$1")" == "$2" ]]; }
prune_build_cache() {
  local help
  help="$(docker builder prune --help)" || return 1
  log 'limiting unused build cache to 10GB'
  if [[ "$help" == *--max-used-space* && "$help" == *--min-free-space* && "$help" == *--reserved-space* ]]; then
    docker builder prune --all --force --max-used-space 10GB \
      --min-free-space 25GB --reserved-space 0 >/dev/null
  elif [[ "$help" == *--keep-storage* ]]; then
    docker builder prune --all --force --keep-storage 10GB >/dev/null
  else
    log 'Docker CLI does not support bounded cache cleanup'
    return 1
  fi
}

build_with_capacity() {
  local docker_root directory free_kib free_inodes build_status=0 cleanup_status=0
  prune_build_cache || fail 'build cache cleanup failed; build was not started'
  docker_root="$(docker info --format '{{.DockerRootDir}}')" \
    || fail 'cannot determine Docker data directory'
  [[ -n "$docker_root" && -d "$docker_root" ]] || fail 'Docker data directory is unavailable'
  for directory in /opt/actions-runner "$docker_root" "$RELEASE_DIR"; do
    free_kib="$(df -Pk "$directory" | awk 'NR == 2 { print $4 }')" \
      || fail "cannot read free disk space at $directory"
    free_inodes="$(df -Pi "$directory" | awk 'NR == 2 { print $4 }')" \
      || fail "cannot read free inodes at $directory"
    [[ "$free_kib" =~ ^[0-9]+$ && "$free_inodes" =~ ^[0-9]+$ ]] \
      || fail "invalid filesystem capacity at $directory"
    (( free_kib >= 20 * 1024 * 1024 )) \
      || fail "insufficient disk at $directory: need 20GiB free after cache cleanup; curate old release images/worktrees or expand storage"
    (( free_inodes >= 500000 )) \
      || fail "insufficient inodes at $directory: need 500000 free before build"
  done
  docker build "$@" || build_status=$?
  prune_build_cache || cleanup_status=$?
  if (( cleanup_status != 0 )); then log 'post-build cache cleanup failed'; fi
  if (( build_status != 0 )); then return "$build_status"; fi
  (( cleanup_status == 0 )) || fail 'image built but cache maintenance failed; deployment stopped'
}

git_as_ethapps() {
  local workdir="$1"
  shift

  runuser -u ethapps -- env -i \
    HOME='/home/ethapps' \
    PATH='/usr/bin:/bin' \
    GIT_SSH_COMMAND="ssh -p 443 -o Hostname=ssh.github.com -o HostKeyAlias=github.com -o ConnectTimeout=15 -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=${KNOWN_HOSTS}" \
    git -C "$workdir" "$@"
}

container_ids() {
  local service="$1"
  local project="$2"

  docker ps \
    --no-trunc \
    --quiet \
    --filter "label=com.docker.compose.project=${project}" \
    --filter "label=com.docker.compose.service=${service}"
}

single_container_id() {
  local service="$1"
  local project="$2"
  local -a ids=()

  local output
  output="$(container_ids "$service" "$project")" || return $?
  [[ -z "$output" ]] || mapfile -t ids <<< "$output"
  [[ "${#ids[@]}" -eq 1 ]] || fail "expected one running ${service} container in ${project}, found ${#ids[@]}"
  printf '%s\n' "${ids[0]}"
}

optional_container_id() {
  local service="$1"
  local project="$2"
  local -a ids=()

  local output
  output="$(container_ids "$service" "$project")" || return $?
  [[ -z "$output" ]] || mapfile -t ids <<< "$output"
  [[ "${#ids[@]}" -le 1 ]] || fail "expected at most one running ${service} container in ${project}, found ${#ids[@]}"
  [[ "${#ids[@]}" -eq 1 ]] && printf '%s\n' "${ids[0]}"
  return 0
}

wait_healthy() {
  local container_id="$1"
  local timeout="$2"
  local state health
  local deadline=$((SECONDS + timeout))

  while ((SECONDS < deadline)); do
    read -r state health < <(
      docker inspect --format \
        '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' \
        "$container_id"
    )

    if [[ "$state" == 'running' && "$health" == 'healthy' ]]; then
      return 0
    fi
    if [[ "$state" == 'exited' || "$state" == 'dead' || "$health" == 'unhealthy' || "$health" == 'missing' ]]; then
      return 1
    fi
    sleep 2
  done

  return 1
}

revision_matches() {
  local image="$1"
  local revision="$2"

  docker image inspect "$image" >/dev/null 2>&1 \
    && [[ "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" == "$revision" ]]
}
