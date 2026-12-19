# Packwise 智慧裝箱助手

用攝影機或照片辨識商品，確認品名、尺寸和重量後，自動推薦紙箱，並按順序顯示每件商品在箱內的位置。繁體中文介面，本機 CPU 執行，不需要 GPU、雲端 AI 帳號或 API 金鑰。

![本機 YOLOX-S 辨識範例照片中的杯子和湯匙](vision.png)

## 在自己的電腦啟動

安裝 64 位元 Python 3.12（支援 3.10～3.13）。在 GitHub 選 **Code → Download ZIP** 並解壓縮，或用 Git 取得完整專案。開啟終端機，進入含有 `start.py` 的資料夾。

| 系統 | 啟動指令 |
| --- | --- |
| Windows | `py -3.12 start.py` |
| macOS / Linux | `python3 start.py` |

首次啟動需要網路。程式會在專案內建立 `.venv`、安裝依賴，並下載約 36 MB 的 YOLOX-S 模型及核對 SHA-256。看到 `Application startup complete` 後，使用 Chrome 或 Edge 開啟 [http://127.0.0.1:8765](http://127.0.0.1:8765)。保留終端機視窗，結束時按 Ctrl+C。下次執行相同指令即可。

如果只需要手動規劃，可以下載 [Packwise.html](Packwise.html) 單檔開啟。單檔模式和 Vite 開發伺服器僅支援手動輸入與相機預覽，AI 功能請從 Python 服務的網址進入。

## 先試一次辨識與裝箱

1. 首次開啟有五件示範商品。按「清空清單」開始新訂單，再選「即時攝影機」→「試用範例圖」。
2. 點「杯子 × 1」確認加入。測試時可填長 12、寬 10、高 12 cm，重量 400 g。這些是範例規格，實際出貨請量測。確認材質與每面緩衝厚度後按「加入清單」。
3. 切換「3D 裝箱」。套用每面 2 cm 緩衝時，杯子外框為 16 × 14 × 16 cm，系統推薦 M 箱。拖曳旋轉、滾輪縮放，或播放逐件引導。俯視時從左上角箱底起算，座標依序向右、向下、往上堆高。
4. 實際操作時，選「開啟攝影機」並允許權限，再按「開始辨識」。也可以選擇 JPEG、PNG 或 WebP 照片。把商品分開、保持光線充足，必要時按「暫停辨識」核對畫面。
5. 同一畫面的同類商品會合併計數，按鈕顯示該組最低分數。點選候選項目會定格，只有按下「加入清單」才入列。每張定格畫面每類只能加入一次。繼續辨識或重拍屬於新一輪，請移走已加入的商品。同類不同規格請分開掃描。
6. 如常出貨同款商品，填寫可區分款式的名稱並勾選記住規格。下次辨識到同類商品時，可從「商品規格」選取。再次記住同類別同名商品會更新規格。清空訂單會保留規格，清除瀏覽器網站資料則會刪除兩者。

![五件商品的裝箱規劃](preview.png)

## 能力與限制

- 模型從 COCO 類別中篩選 39 種常見商品，可在攝影機頁展開列表。信心分數門檻 0.4，可能漏認或誤認。無法分辨特定 SKU、判斷真正材質或量測公分和重量。模型沒有耳機、香水等專用標籤，請修正名稱或手動新增。
- 易碎品禁止上方堆疊。杯子、瓶子等預設直立並建議每面預留 2 cm；電子產品等建議防震。請依實物與運輸測試修正。尺寸、重量與單面緩衝以整數 cm、g 輸入，每單最多 20 件。
- 系統以含緩衝的長方體外框搜尋四種箱型，檢查重疊、越界、底面完整支撐、允許方向與堆疊。依多種排序嘗試低高度或集中堆疊，回傳首個找到可行配置的箱型，搜尋可能漏解。利用率含包材，重量只計商品。尚未驗證重心、耐壓、紙箱承重或實際放置姿態。
- 攝影機預覽不會送出影像。啟用辨識後，瀏覽器每次送一張長邊最多 960 px 的 JPEG 至同源本機服務，每秒最多約 2.5 次，依 CPU 速度調整。影像只在記憶體中處理。暫停時保留最後辨識畫面和鏡頭連線，關閉鏡頭、切回 3D 或切離分頁會停止串流。商品清單及自選規格存在目前網址的 localStorage。
- 模型下載失敗時請確認可連線至 media.githubusercontent.com，若有校驗錯誤，移除專案中的 yolox.onnx 再重啟。無法開啟相機時請檢查作業系統及網站權限，或改用照片辨識。

## 開發與測試

Python 服務直接提供已建置的 Packwise.html。修改前端後用 Node.js 24 重新建置並重新整理 8765 網頁。執行以下指令前請先啟動本機服務。

```sh
npm ci
npm test
npm run build
npm run test:camera
```

瀏覽器測試使用 Chromium 和模擬攝影機，仍會實際執行模型。預設瀏覽器路徑為 `/usr/bin/chromium`，可設定環境變數 `CHROMIUM` 指向 Chrome 或 Chromium 執行檔。

Python 測試需在專案虛擬環境中安裝測試用 HTTP 用戶端。Windows 請將下方的 `.venv/bin/python` 換成 `.venv\Scripts\python.exe`。

```sh
.venv/bin/python -m pip install httpx==0.28.1
.venv/bin/python -m unittest discover -s tests -v
```

| 檔案 | 職責 |
| --- | --- |
| server.py、detector.py | FastAPI 同源服務、模型校驗、OpenCV DNN 前後處理及同類別非極大值抑制 |
| camera.js、catalog.js | 影像擷取、辨識覆蓋框、單幀計數、包裝建議 |
| main.js、packing.js、view.js | 規格管理、裝箱搜尋、SVG 正交投影與放置順序 |
| standalone.js | 建置 dist/ 後將腳本及樣式嵌入 Packwise.html |

模型採用 [OpenCV Zoo YOLOX-S](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_yolox)（Apache-2.0），權重於首次使用時下載。範例照片來自 [scikit-image coffee](https://github.com/scikit-image/scikit-image/blob/v0.22.0/skimage/data/coffee.png)，Rachel Michetti 攝影，Pikolo Espresso Bar，CC0。
