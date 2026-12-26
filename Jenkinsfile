// Jenkins runs the frontend checks and builds the linux/amd64 Docker image for the Frontend VPS.
// Only branch builds from develop and main publish to GHCR.

pipeline {
    agent { label 'frontend-builder' }

    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 45, unit: 'MINUTES')
    }

    environment {
        CI = 'true'
        NEXT_TELEMETRY_DISABLED = '1'
        COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
        NODE_VERSION = '22.23.4'

        IMAGE_REPO = 'ghcr.io/alextsapin/inctagram-frontend'

        // Next.js embeds NEXT_PUBLIC_* values, including the public reCAPTCHA site keys, at build time.
        NEXT_PUBLIC_API_URL = 'https://api.blackdragonmedia.info'
        NEXT_PUBLIC_CLIENT_IP_ENABLED = 'false'
        NEXT_PUBLIC_CLIENT_IP_HEADER = 'X-Client-IP'
        NEXT_PUBLIC_CLIENT_IP_SERVICE_URL = 'https://api.ipify.org?format=json'
        SERVER_API_URL = 'https://api.blackdragonmedia.info'
        NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX = '6Lc71AQuAAAAANehzC_S9hq6A2Hzn02YZeFtsPzN'
        NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE = '6LfF0wQuAAAAAPKRG6ec8X-B4m0JOsjngS4o6gyK'
    }

    stages {
        stage('Checkout') {
            steps {
                script {
                    def revision = checkout scm
                    // The Git plugin reports the selected ref even for a detached checkout in Pipeline from SCM.
                    withEnv(["CHECKOUT_REF=${revision.GIT_BRANCH ?: ''}"]) {
                        env.IMAGE_CHANNEL = sh(returnStdout: true, script: '''
                            set -eu
                            case "$CHECKOUT_REF" in
                                refs/heads/*) branch="${CHECKOUT_REF#refs/heads/}" ;;
                                refs/remotes/origin/*) branch="${CHECKOUT_REF#refs/remotes/origin/}" ;;
                                origin/*) branch="${CHECKOUT_REF#origin/}" ;;
                                '') branch="${BRANCH_NAME:-}" ;;
                                *) branch="$CHECKOUT_REF" ;;
                            esac

                            if [ -n "${CHANGE_ID:-}${ghprbPullId:-}${TAG_NAME:-}" ] || [ "${BRANCH_NAME:-$branch}" != "$branch" ]; then
                                echo ci
                            else
                                case "$branch" in
                                    develop) echo dev ;;
                                    main) echo prod ;;
                                    *) echo ci ;;
                                esac
                            fi
                        ''').trim()
                    }
                    env.SITE_URL = env.IMAGE_CHANNEL == 'prod' ? 'https://blackdragonmedia.info' : 'https://dev.blackdragonmedia.info'
                }
            }
        }

        stage('Prepare Node.js') {
            steps {
                sh '''
                    set -eu

                    case "$(uname -s):$(uname -m)" in
                        Linux:x86_64) node_platform='linux-x64' ;;
                        Linux:aarch64|Linux:arm64) node_platform='linux-arm64' ;;
                        *)
                            echo "ERROR: Unsupported Jenkins agent: $(uname -s) / $(uname -m)" >&2
                            exit 1
                            ;;
                    esac

                    if ! command -v sha256sum >/dev/null 2>&1; then
                        echo 'ERROR: sha256sum is required to verify the Node.js archive.' >&2
                        exit 1
                    fi

                    tools_dir="$WORKSPACE/.ci-tools"
                    node_home="$tools_dir/node"
                    archive="node-v${NODE_VERSION}-${node_platform}.tar.gz"
                    url="https://nodejs.org/dist/v${NODE_VERSION}"
                    mkdir -p "$tools_dir"

                    download() {
                        if command -v curl >/dev/null 2>&1; then
                            curl --fail --location --silent --show-error --retry 3 \
                                --connect-timeout 20 --output "$2" "$1"
                        elif command -v wget >/dev/null 2>&1; then
                            wget --quiet --tries=3 --timeout=30 --output-document="$2" "$1"
                        else
                            echo 'ERROR: Neither curl nor wget is installed on the Jenkins agent.' >&2
                            exit 1
                        fi
                    }

                    if [ ! -x "$node_home/bin/node" ] || \
                       [ "$("$node_home/bin/node" --version)" != "v${NODE_VERSION}" ]; then
                        cd "$tools_dir"
                        echo "Downloading Node.js v${NODE_VERSION} for ${node_platform} ..."
                        download "$url/$archive" "$archive"
                        download "$url/SHASUMS256.txt" SHASUMS256.txt

                        # Verify the downloaded archive against the official SHA-256 list.
                        awk -v name="$archive" '$2 == name {print; found=1} END {if (!found) exit 1}' \
                            SHASUMS256.txt | sha256sum --check -

                        tar -xzf "$archive"
                        rm -rf "$node_home"
                        mv "node-v${NODE_VERSION}-${node_platform}" "$node_home"
                        rm -f "$archive" SHASUMS256.txt
                    fi

                    "$node_home/bin/node" --version
                '''
            }
        }

        stage('Check toolchain') {
            steps {
                sh '''
                    set -eu
                    export PATH="$WORKSPACE/.ci-tools/node/bin:$PATH"
                    export COREPACK_HOME="$WORKSPACE/.ci-tools/corepack-cache"

                    node --version
                    corepack --version
                    corepack enable pnpm
                    pnpm --version
                '''
            }
        }

        stage('Validate payment configuration') {
            steps {
                script {
                    def paymentEnvironment = 'CI'
                    if (env.IMAGE_CHANNEL == 'dev') {
                        paymentEnvironment = 'Development'
                    } else if (env.IMAGE_CHANNEL == 'prod') {
                        paymentEnvironment = 'Production'
                    }

                    def resolved = sh(
                        returnStdout: true,
                        script: """
                            set -eu
                            export PATH="\$WORKSPACE/.ci-tools/node/bin:\$PATH"
                            export PAYMENT_ENVIRONMENT_LABEL='${paymentEnvironment}'
                            node scripts/validate-payment-origins.mjs
                        """
                    ).trim()

                    def allowed = [
                        'NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN',
                        'NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN',
                    ]
                    def assigned = [] as Set

                    resolved.split('\n').each { line ->
                        def separator = line.indexOf('=')
                        if (separator <= 0) {
                            error('Payment configuration validator returned an unexpected line.')
                        }

                        def key = line.substring(0, separator)
                        def value = line.substring(separator + 1)
                        if (!allowed.contains(key) || !value) {
                            error('Payment configuration validator returned an unexpected variable.')
                        }

                        env."${key}" = value
                        assigned << key
                    }

                    if (assigned.size() != allowed.size() || !assigned.containsAll(allowed)) {
                        error('Payment configuration validator did not return both checkout origins.')
                    }
                }
            }
        }

        stage('Install dependencies') {
            steps {
                sh '''
                    set -eu
                    export PATH="$WORKSPACE/.ci-tools/node/bin:$PATH"
                    export COREPACK_HOME="$WORKSPACE/.ci-tools/corepack-cache"
                    corepack pnpm install --frozen-lockfile
                '''
            }
        }

        stage('TypeScript') {
            steps {
                sh '''
                    set -eu
                    export PATH="$WORKSPACE/.ci-tools/node/bin:$PATH"
                    export COREPACK_HOME="$WORKSPACE/.ci-tools/corepack-cache"
                    # Generate Next.js types before TypeScript checking.
                    corepack pnpm exec next typegen
                    corepack pnpm exec tsc --noEmit
                '''
            }
        }

        stage('ESLint and Stylelint') {
            steps {
                sh '''
                    set -eu
                    export PATH="$WORKSPACE/.ci-tools/node/bin:$PATH"
                    export COREPACK_HOME="$WORKSPACE/.ci-tools/corepack-cache"
                    corepack pnpm lint
                '''
            }
        }

        stage('Next.js build') {
            steps {
                sh '''
                    set -eu
                    export PATH="$WORKSPACE/.ci-tools/node/bin:$PATH"
                    export COREPACK_HOME="$WORKSPACE/.ci-tools/corepack-cache"
                    # Use the origins resolved and validated before dependency install.
                    test -n "$NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN"
                    test -n "$NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN"
                    corepack pnpm build
                '''
            }
        }

        stage('Build Docker image') {
            steps {
                script {
                    def commitSha = sh(
                        script: 'git rev-parse --short=12 HEAD',
                        returnStdout: true
                    ).trim()
                    env.IMAGE_TAG = "${env.IMAGE_CHANNEL}-${env.BUILD_NUMBER}-${commitSha}"
                }
                sh '''
                    set -eu
                    docker buildx build \
                        --platform linux/amd64 \
                        --load \
                        --provenance=false \
                        --sbom=false \
                        --build-arg "SITE_URL=$SITE_URL" \
                        --build-arg "SERVER_API_URL=${SERVER_API_URL:-}" \
                        --build-arg "NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN=$NEXT_PUBLIC_STRIPE_CHECKOUT_ORIGIN" \
                        --build-arg "NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN=$NEXT_PUBLIC_YOOKASSA_CHECKOUT_ORIGIN" \
                        --build-arg "NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL:-}" \
                        --build-arg "NEXT_PUBLIC_CLIENT_IP_ENABLED=$NEXT_PUBLIC_CLIENT_IP_ENABLED" \
                        --build-arg "NEXT_PUBLIC_CLIENT_IP_HEADER=$NEXT_PUBLIC_CLIENT_IP_HEADER" \
                        --build-arg "NEXT_PUBLIC_CLIENT_IP_SERVICE_URL=$NEXT_PUBLIC_CLIENT_IP_SERVICE_URL" \
                        --build-arg "NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX=$NEXT_PUBLIC_RECAPTCHA_SITE_KEY_CHECKBOX" \
                        --build-arg "NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE=$NEXT_PUBLIC_RECAPTCHA_SITE_KEY_INVISIBLE" \
                        -t "$IMAGE_REPO:$IMAGE_TAG" .
                '''
            }
        }

        stage('Push Docker image') {
            when {
                expression { env.IMAGE_CHANNEL in ['dev', 'prod'] }
            }
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'inctagram-ghcr-push',
                    usernameVariable: 'GHCR_USERNAME',
                    passwordVariable: 'GHCR_TOKEN'
                )]) {
                    sh '''
                        set +x
                        set -eu

                        DOCKER_CONFIG="$(mktemp -d)"
                        export DOCKER_CONFIG
                        trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
                        # Keep GHCR credentials out of the agent's default credential helper.
                        printf '%s\\n' '{"auths":{"ghcr.io":{}}}' > "$DOCKER_CONFIG/config.json"

                        printf '%s\\n' "$GHCR_TOKEN" | docker login ghcr.io --username "$GHCR_USERNAME" --password-stdin
                        unset GHCR_TOKEN
                        docker push --platform linux/amd64 "$IMAGE_REPO:$IMAGE_TAG"
                    '''
                }
                echo "Published ${env.IMAGE_REPO}:${env.IMAGE_TAG} for ${env.IMAGE_CHANNEL == 'dev' ? 'dev.blackdragonmedia.info' : 'blackdragonmedia.info'}."
            }
        }

        stage('Deploy Development') {
            when {
                // Checkout assigns dev only to a develop branch build.
                expression { env.IMAGE_CHANNEL == 'dev' && env.JOB_NAME == 'inctagram-development' }
            }
            steps {
                sh 'sh scripts/deploy-development.sh'
            }
        }

        stage('Deploy Production') {
            when {
                // Checkout assigns prod only to a main branch build.
                expression { env.IMAGE_CHANNEL == 'prod' && env.JOB_NAME == 'inctagram-production' }
            }
            steps {
                sh 'sh scripts/deploy-production.sh'
            }
        }
    }

    post {
        success {
            echo 'Inctagram CI passed.'
        }
        failure {
            echo 'Inctagram CI/CD failed. See Console Output for the failed stage.'
        }
    }
}
