# Ultimate 2026/7 Countdown

2026 最後 67 秒，用雙手把 6 換成 7。A camera game for the last 67 seconds of 2026.

- 鏡頭在裝置上偵測「67」手勢（一手上、一手下，交換一次算 1 次）
- 各地玩家照自己的時區倒數，各有自己的排行榜
- 歸零時 6 撞飛 7，7 再飛回來把 6 撞出 2026
- 玩完把縮時、成績和新年願望做成 1080×1920 的 IG 限動影片，全程不上傳

## 怎麼跑

- **網站**：Cloudflare Worker，推到 `main` 就自動部署（Build command `npm run build`，Deploy command `npx wrangler deploy`）。
- **排行榜資料**：Google Cloud Run + Firestore。在 [Cloud Shell](https://shell.cloud.google.com/) 貼這一行，重跑也安全：

  ```sh
  curl -fsSL https://raw.githubusercontent.com/Shih28/ultimate-2026-7-counter/main/cloud/setup.sh | bash
  ```

  跑完把 `BOARD_URL`、`BOARD_KEY` 貼到 Worker 的 **Settings → Variables and Secrets**，類型都選 Secret。沒設定之前，成績先存在 Cloudflare 的備用榜；兩邊不會混在一起。
- 打開 `/api/health` 可以看到現在用哪一邊：`{"ok":true,"board":"google"}`。

## 規則

- 每個時區照自己的當地時間：23:30 開放進場，23:58:53 自動開打，00:01 公布 67 王和所有人的名次，公布後才能做跨年限動。
- 一台裝置一個成績。中途斷線或重整可以接回去，次數還在，秒數照跑。
- 名字開打前填，歸零後成績自動送出；沒訊號就先存在裝置上，公布前會一直重試。
- 練習不進榜，也沒有跨年動畫。

## 安全

- 密鑰只存在 Cloudflare 和 Cloud Run，不進 repo，也不會送到瀏覽器。
- 瀏覽器只跟 Worker 說話；Cloud Run 只收帶 `X-Board-Key` 的請求，最多開 10 台，灌爆也有上限。
- 每個 IP 有連線次數上限，每個 IP 每屆最多 1000 個名字；榜單有快取，再多人看也只問資料庫一次。
- 鏡頭畫面、影片和願望都不離開裝置。

## 開發

```sh
npm install
npm run preview   # http://localhost:8787，用本機的備用榜
npm test
```

`npm test` 會用 160 個已知答案的假玩家核對排行榜。想連 Google 那一邊一起核對，先開 Firestore 模擬器，再加上 `FIRESTORE_EMULATOR_HOST=127.0.0.1:8088`。

**測試模式**：網址後面加 `?test=<代碼>`，可以跳到跨年夜的任何時刻，成績進獨立的測試榜。repo 裡只有代碼的指紋，沒有代碼本身。

**刪掉不雅暱稱**：打開 `/boss.html`，按「產生密碼」，把它存成 Worker 的 Secret `ADMIN_KEY`，之後就能在那一頁刪。密碼只存在你的瀏覽器和 Cloudflare。

**改了畫面上的中文**：重跑 `scripts/subset-font.py`，新字才會第一時間出現。

## 檔案

| 位置 | 內容 |
| --- | --- |
| `src/main.js`、`src/state.js` | 進場、換畫面、按鈕；整頁共用的狀態 |
| `src/home.js`、`src/view.js` | 首頁倒數與入口、每一格的畫面 |
| `src/board.js`、`src/post.js` | 排行榜；自己的成績送出、重試、名次 |
| `src/share.js`、`src/story.js` | 做限動的畫面、限動影片 |
| `src/game.js` | 一場遊戲的流程 |
| `src/detector.js`、`src/swing.js` | 身體偵測、計數規則 |
| `src/stage3d.js`、`src/scene.js` | 3D 舞台與運鏡、終極動畫時間軸 |
| `src/art.js`、`src/audio.js` | 用程式畫的美術、用程式合成的音效 |
| `src/i18n.js`、`src/tiers.js` | 中英文文案、稱號與語錄 |
| `worker/` | API、規則、限流、暱稱過濾、備用榜 |
| `cloud/` | Google Cloud 上的排行榜與安裝腳本 |
| `src/vault.js`、`src/outside.js` | 把跨年那場存在裝置上；從 App 內建瀏覽器帶出去 |
| `boss.html`、`src/boss.js` | 刪暱稱的管理頁 |
| `src/testmode.js`、`src/testpanel.js` | 測試模式 |

字型：Titan One、Sedgwick Ave Display、Chiron GoRound TC（皆為 SIL OFL 1.1）。偵測模型：MediaPipe Pose Landmarker Lite（Apache 2.0）。
