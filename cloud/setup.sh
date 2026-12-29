#!/usr/bin/env bash
# Puts the 67 leaderboard on Google Cloud. Paste this one line into Cloud Shell; running it again is safe:
#   curl -fsSL https://raw.githubusercontent.com/Shih28/ultimate-2026-7-counter/main/cloud/setup.sh | bash
set -uo pipefail
main() {
  local PROJECT="${1:-ultimate-67counter}" REGION="asia-east1" NAME="board-67"
  local SRC="https://raw.githubusercontent.com/Shih28/ultimate-2026-7-counter/main/cloud"
  say() { printf '\n\033[1;33m%s\033[0m\n' "$*"; }
  die() { printf '\n\033[1;31m停在這裡：%s\033[0m\n把上面的訊息截圖貼回對話就好（畫面上如果有 BOARD_KEY，請先遮掉）。\n' "$*"; exit 1; }
  # New accounts take a moment to spread, so the first refusals are expected and only the last one is shown.
  retry() { local n out; for n in 1 2 3 4 5 6; do out=$("$@" 2>&1) && return 0; echo "  Google 還在準備，等一下自動再試（$n/6）"; sleep $((n * 5)); done; echo "$out"; return 1; }

  say "1/6 使用專案 $PROJECT"
  gcloud config set project "$PROJECT" --quiet || die "找不到專案 $PROJECT"
  local NUMBER; NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)') || die "這個帳號打不開專案 $PROJECT，確認 Cloud Shell 右上角是同一個 Google 帳號"

  say "2/6 開啟需要的服務（大約 1 分鐘）"
  retry gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com secretmanager.googleapis.com --quiet || die "服務開不起來，多半是專案還沒連到帳單帳戶"

  say "3/6 建立資料庫（台灣機房）"
  if ! gcloud firestore databases describe --database='(default)' --format='value(name)' >/dev/null 2>&1; then
    retry gcloud firestore databases create --location="$REGION" --type=firestore-native --quiet || die "資料庫沒建成"
  fi
  [ "$(gcloud firestore databases describe --database='(default)' --format='value(type)')" = "FIRESTORE_NATIVE" ] || die "這個專案原本就有另一種模式的資料庫"

  say "4/6 設定權限"
  local SA="$NAME@$PROJECT.iam.gserviceaccount.com" BUILDER="$NUMBER-compute@developer.gserviceaccount.com"
  gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || gcloud iam service-accounts create "$NAME" --display-name="67 leaderboard" --quiet || die "服務帳號沒建成"
  retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role=roles/datastore.user --condition=None --quiet || die "資料庫權限沒設成"
  retry gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$BUILDER" --role=roles/run.builder --condition=None --quiet || die "建置權限沒設成"

  say "5/6 上傳排行榜程式（大約 2 到 4 分鐘）"
  local DIR KEY URL; DIR=$(mktemp -d) || die "沒有暫存空間"
  for f in server.js package.json; do curl -fsSL "$SRC/$f" -o "$DIR/$f" || die "程式下載失敗"; done
  # The key lives in Secret Manager. Running this again keeps the same key, so Cloudflare never needs changing twice.
  KEY=$(gcloud secrets versions access latest --secret=board-key 2>/dev/null)
  if [ -z "$KEY" ]; then
    KEY=$(gcloud run services describe "$NAME" --region="$REGION" --format=json 2>/dev/null | python3 -c 'import json,sys
try: print(next(e["value"] for e in json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0]["env"] if e["name"]=="BOARD_KEY"))
except Exception: pass')  # first version of this script kept it in the service settings
    [ -n "$KEY" ] || KEY=$(openssl rand -hex 32)
    gcloud secrets describe board-key >/dev/null 2>&1 || gcloud secrets create board-key --replication-policy=automatic --quiet || die "鑰匙的保險箱沒建成"
    printf '%s' "$KEY" | gcloud secrets versions add board-key --data-file=- --quiet || die "鑰匙沒放進保險箱"
  fi
  retry gcloud secrets add-iam-policy-binding board-key --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --quiet || die "鑰匙權限沒設成"
  local FLAGS=(--region="$REGION" --service-account="$SA" --set-env-vars="GOOGLE_CLOUD_PROJECT=$PROJECT" --set-secrets="BOARD_SECRET=board-key:latest" --allow-unauthenticated --min-instances=0 --max-instances=10 --max=10 --concurrency=80 --cpu=1 --memory=512Mi --timeout=15 --quiet)
  if ! gcloud run deploy "$NAME" --source="$DIR" "${FLAGS[@]}"; then
    say "第一種上傳方式沒成功，換另一種再試"; sleep 45
    gcloud run deploy "$NAME" --source="$DIR" "${FLAGS[@]}" || { gcloud services enable storage.googleapis.com --quiet; gcloud beta run deploy "$NAME" --source="$DIR" --no-build --base-image=nodejs24 --command=node --args=server.js "${FLAGS[@]}"; } || die "程式沒上傳成功"
  fi
  URL=$(gcloud run services describe "$NAME" --region="$REGION" --format='value(status.url)')
  rm -rf "$DIR"

  say "6/6 測試"
  local OK; for _ in 1 2 3 4 5 6; do OK=$(curl -s -m 20 -H "X-Board-Key: $KEY" "$URL/top?year=2027&region=TW"); case "$OK" in *'"rows"'*) break ;; esac; sleep 8; done
  case "$OK" in *'"rows"'*) ;; *) die "程式上去了，但連不到資料庫。回應：$OK" ;; esac

  cat <<END

================================================================
 排行榜裝好了。最後一步，到 Cloudflare 貼兩個值（類型都選 Secret）：

   名稱：BOARD_URL
   值：  $URL

   名稱：BOARD_KEY
   值：  $KEY

 BOARD_KEY 等於排行榜的鑰匙，只貼到 Cloudflare，不要貼到對話或截圖。
================================================================
END
}
main "$@" </dev/null
