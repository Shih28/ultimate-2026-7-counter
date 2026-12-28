# Ultimate 2026/7 Countdown

2026 最後 67 秒，用雙手把 6 換成 7。A camera game for the last 67 seconds of 2026.

- 鏡頭在裝置上偵測「67」手勢（一手上、一手下，交換一次算 1 次）
- 各地玩家照自己的時區倒數，各有自己的排行榜
- 歸零時 6 撞飛 7，7 再飛回來把 6 撞出 2026
- 玩完把縮時、成績和新年願望做成 1080×1920 的 IG 限動影片，全程不上傳

## 放上 Cloudflare

1. 登入 [Cloudflare Dashboard](https://dash.cloudflare.com/)，進 **Workers & Pages**，選擇匯入 Git repository，挑這個 repo。
2. Build command 填 `npm run build`，Deploy command 填 `npx wrangler deploy`。
3. 部署完會拿到 `https://<名稱>.<帳號>.workers.dev`。排行榜的資料庫會自動建立，不用另外設定。
4. 之後買了網域，在這個 Worker 的 **Settings → Domains & Routes** 加上去。

也可以在自己電腦上部署：`npm install && npx wrangler login && npm run deploy`。

## 開發

```sh
npm install
npm run preview   # http://localhost:8787，含排行榜
npm test
```

**彩排跨年場**：在 `.dev.vars` 寫 `CLOCK_OFFSET_MS=<毫秒>`，伺服器的時鐘會往後撥，網頁會跟著伺服器的時間走。

**刪掉不雅暱稱**：設定密鑰 `npx wrangler secret put ADMIN_KEY`，再送出
`curl -X DELETE -H "Authorization: Bearer <ADMIN_KEY>" https://<網址>/api/score/<id>`（id 在 `/api/board?region=TW` 裡）。

## 檔案

| 位置 | 內容 |
| --- | --- |
| `src/game.js` | 一場遊戲的流程 |
| `src/detector.js`、`src/swing.js` | 身體偵測、計數規則 |
| `src/stage3d.js`、`src/scene.js` | 3D 舞台與運鏡、終極動畫時間軸 |
| `src/art.js`、`src/audio.js` | 用程式畫的美術、用程式合成的音效 |
| `src/story.js` | 限動影片 |
| `src/i18n.js`、`src/tiers.js` | 中英文文案、稱號與語錄 |
| `worker/` | 排行榜 API、防作弊、暱稱過濾 |

字型：Titan One、Sedgwick Ave Display、LXGW Marker Gothic（皆為 SIL OFL 1.1）。偵測模型：MediaPipe Pose Landmarker Lite（Apache 2.0）。
