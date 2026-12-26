# 開放解剖圖譜

在瀏覽器裡使用的開源 3D 解剖圖譜、考試練習與訓練動作參考工具。不需帳號,資料全部在本機;筆記與答題紀錄存在瀏覽器的 localStorage。

## 啟動

需要 Node.js 20.11 以上。

```bash
npm install
npm run dev
```

`npm run build` 會輸出可放到任何靜態主機的 `dist/`。`npm test` 執行測試。

## 功能

- 2,148 個可點選結構、14 個系統,中英文名稱
- 旋轉、隱藏、單獨顯示、透視、肌肉分層、三方向切面、名稱標籤、收藏、儲存視角、個人筆記
- 肌肉起點、止點、神經、動作,以及結構的考試重點
- 四種測驗:看圖認名、依名找位、拼寫、觀念題;答錯的題目會依間隔重複優先出現

- 12 條筋膜線:在模型上標出路徑(可選左、右起始側),附解剖證據強度與推薦動作
- 104 個訓練動作:點肌肉就列出推薦動作;可依部位、器材,以及矢狀面、額狀面、水平面、抗伸展、抗屈曲、抗側屈、抗旋轉、伸展篩選

## 使用聲明

- 訓練內容是一般健身資訊,**不是醫療建議**,也不能取代醫師、物理治療師或教練的評估。
- 筋膜線是 Thomas W. Myers 提出的概念,不屬於標準解剖學名詞。證據標示依據 [Wilke 等,2016](https://doi.org/10.1016/j.apmr.2015.07.023) 的系統性回顧;連結是否影響動作表現仍缺乏證據。
- 本專案與 Thomas W. Myers、Anatomy Trains 及其出版社無關,說明文字為自行撰寫,未使用其圖文。

## 已知缺口

- **沒有 3D 模型**:外陰、女性尿道、子宮與卵巢的韌帶、乳腺、胎盤、胸管與大部分淋巴管、臀下神經、甲狀腺上動脈、舌動脈、耳後動脈。
- **補充結構的位置是近似值**:周邊神經、腦神經、咀嚼肌、表情肌、腹肌、多數韌帶、肺葉、甲狀腺等 238 種結構來自另一個人體模型(Z-Anatomy),以 199 塊相同的骨骼對位後併入。貼骨處仍可能有幾公釐的誤差或輕微穿入;不要用來判斷精確距離。資訊卡會標示「模型:Z-Anatomy」。
- **女性器官放在男性骨盆裡**:骨骼模型是男性,女性器官(Human Reference Atlas)以骨盆對位後放入,骨盆表面的平均差異約 8 mm。不要用它判斷器官到骨盆壁的距離。女性膀胱已壓扁成空虛狀態,因為來源模型會穿過恥骨。**陰道是程式畫的示意模型**,不是真實掃描。
- 「女性生殖」與「泌尿與男性生殖」位置重疊,請一次只開一個。

`content/` 的中文名稱、重點、題目、筋膜線與訓練動作由 AI 撰寫,尚未經解剖學或運動專業人員審訂。發現錯誤請直接修改。

## 修改內容

| 檔案 | 內容 |
| --- | --- |
| `content/names-zh.txt` | 英文=中文名稱 |
| `content/supplement.txt` | 取自 Z-Anatomy 的結構與中文名稱 |
| `content/female.txt` | 女性生殖器官的結構與中文名稱 |
| `content/muscles.txt` | 肌肉層次、起止點、神經、動作 |
| `content/lines.txt` | 筋膜線的路徑、證據等級 |
| `content/exercises.txt` | 訓練動作、面向、器材、對應肌肉 |
| `content/notes.txt` | 考試重點 |
| `content/bank.txt` | 配對題庫 |

只改 `lines.txt`、`exercises.txt` 時,執行 `npm run training` 即可,不需要下載原始模型。

改其他檔案後執行 `npm run data` 重新產生 `public/data/`。這需要先從 [BodyParts3D 下載頁](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html)取得 `isa_BP3D_4.0_obj_99.zip`(136 MB)與 `isa_element_parts.txt`,放到 `data/raw/`,並把所有 `.obj` 解壓到 `data/raw/obj/`。再執行 `npm run fetch-supplement` 下載 Z-Anatomy 補充模型(約 30 MB);略過這一步仍可建置,只是沒有補充結構。女性生殖器官用 `npm run fetch-female` 下載(約 4 MB),同樣可略過。

## 部署到 GitHub Pages

1. 在 GitHub 儲存庫的 Settings → Pages,把 Source 設為 **GitHub Actions**。
2. 推送到 `main`,或在 Actions 頁手動執行「Deploy to GitHub Pages」。

流程會先跑測試再打包,測試失敗就不會發布。設定檔在 `.github/workflows/deploy.yml`。

## 授權

| 內容 | 授權 |
| --- | --- |
| 程式碼與 `content/` 文字 | MIT |
| `public/data/` 的 BodyParts3D 模型 | CC BY 4.0 |
| `public/data/female.bin` | CC BY 4.0 |
| `public/data/zanatomy.bin` | CC BY-SA 4.0 |

公開散布前請先讀 [ATTRIBUTION.md](ATTRIBUTION.md)。
