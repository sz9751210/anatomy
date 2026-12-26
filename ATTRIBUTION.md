# 模型資料授權

程式碼與 `content/` 的文字採 MIT 授權。3D 模型來自三個來源,授權不同,分開存放。散布時每一段標示都必須保留。

## 1. BodyParts3D:`public/data/` 內除 `zanatomy.bin`、`female.bin` 以外的 `.bin`

> BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

- 資料庫:https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html
- 授權:https://creativecommons.org/licenses/by/4.0/
- 版本:4.0,`isa_BP3D_4.0_obj_99.zip`
- 論文:Mitsuhashi et al. (2009), https://doi.org/10.1093/nar/gkn613

改作內容:合併同名網格、簡化幾何、轉換座標軸、量化與壓縮、重新分類與配色、加入中文名稱、移除毛髮,並更正三個左右標示與位置不符的網格(FJ1469、FJ1469M、FJ2190)。

## 2. Z-Anatomy:`public/data/zanatomy.bin`

> Z-Anatomy, licensed under CC Attribution-ShareAlike 4.0 International. Based on BodyParts3D, © The Database Center for Life Science.

- 原始專案:https://github.com/Z-Anatomy/Models-of-human-anatomy(commit `e38ea5e6c7e22d229a975f3fde563a5aca52099e`)
- GLB 轉檔:https://github.com/authorOd/3d-anatomy-atlas,資料版本 1.2.0(只使用模型資料,未使用其程式碼)
- 部分腦神經改作自 University of Dundee 的「Cranial Nerves and Foramina」,CC BY 4.0
- 授權:https://creativecommons.org/licenses/by-sa/4.0/

改作內容:選取 238 種結構、以骨骼為基準變形對位到 BodyParts3D 的姿勢、更正鏡像網格的面方向、把貼骨的薄組織移出骨面、簡化、量化與壓縮、配色、加入中文名稱。

`zanatomy.bin` 及其改作**必須以 CC BY-SA 4.0 相同方式分享**。

## 3. Human Reference Atlas:`public/data/female.bin`

> 3D Reference Organs (female uterus v1.2, ovary v1.3, fallopian tube v1.2, urinary bladder v1.2), Human Reference Atlas / HuBMAP Consortium, licensed under CC Attribution 4.0 International. Created from the Visible Human Dataset, courtesy of the U.S. National Library of Medicine.

- 來源:https://humanatlas.io/3d-reference-library
- 授權:https://creativecommons.org/licenses/by/4.0/
- 女性骨盆 v1.3 只用於計算對位,未包含在輸出中

改作內容:以骨盆對位到 BodyParts3D、合併膀胱各部、把膀胱前後徑壓扁(來源模型與恥骨重疊)、簡化、量化與壓縮、配色、加入中文名稱。原始節點 `VH_F_abdominal_ostium_of_uterine_tube` 位於子宮角,依位置改稱「輸卵管子宮口」。

同檔案中的「陰道」由本專案程式產生(MIT),是示意形狀,不屬於 Human Reference Atlas。

## 公開散布前請注意

- Z-Anatomy 的說明主張:把其模型整合進應用程式時,修改後的模型與應用程式的程式碼都要公開分享。本專案的程式碼以 MIT 公開,符合這個要求;若要做成閉源產品,請先移除 `zanatomy.bin` 或向 Z-Anatomy 確認。
- Z-Anatomy 宣布 2027 年起的版本改用 CC BY-NC-SA 4.0(禁止商業使用)。本專案使用的是 2027 年以前取得、以 CC BY-SA 4.0 發布的版本。更新來源檔前請重新確認授權。
- 不需要這些補充模型時,刪除 `data/raw/zanatomy/` 後執行 `npm run data`,即可產生只含 BodyParts3D 的版本。
