# 魔方作品展（Merge Cube / 紙方塊 AR 作品檢視器）

學生用手機瀏覽器（免安裝）把自己的 3D 作品（.glb / .gltf / .obj / .stl）放到 Merge Cube 或列印的紙方塊上，轉動方塊即可從各角度觀看。

- `index.html`：學生頁（選方塊、選作品、AR、3D 預覽、拍照）
- `setup.html`：老師設定頁（拍照登錄 Merge Cube 六面、列印 QR Code）
- `print.html` / `print/paper-cube-A4.pdf`：紙方塊展開圖
- `upload.html`：學生自己上傳 / 取代 / 刪除作品（班級＋座號＋PIN）
- `apps-script/Code.gs`：貼到 Google Apps Script 的後端，作品存在老師的 Google 雲端硬碟；網址填在 `js/config.js`
- `guide.html`：教師使用說明（架站、匯出模型、常見問題）
- `models/`：班級作品庫（放 .glb；`models.json` 可設定名稱與作者）
- `targets/`：追蹤檔（`paper-cube.mind` 已內建；`merge-cube.mind` 由老師在設定頁產生後上傳）

必須放在 https 網址（例如 GitHub Pages）才能開啟相機。詳細步驟請看 guide.html。

技術：MindAR 1.2.5 影像追蹤 + three.js 0.160（皆由 jsDelivr CDN 載入）。
