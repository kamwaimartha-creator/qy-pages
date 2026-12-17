# QY統計系統（免費試用版：GitHub Pages + Supabase）

同事用瀏覽器開網址、輸入電郵和密碼登入即可使用，幾個人共用同一份資料。
前端是純靜態網站（放 GitHub Pages，免費），資料和登入放在 Supabase 免費雲端資料庫。
系統不載入任何 CDN／Google 字體，國內網絡少一個被攔截的來源。

> ⚠ 這是**免費試用版**，適合先俾同事試用、俾老闆睇效果。
> 正式日日入單建議用香港伺服器版（`qy-web`，約 ¥54–56／月），穩定好多，見文末「搬去香港伺服器版」。

## 功能

與香港伺服器版 `qy-web` 相同：自動識別文字貼上填表、收客記錄（多位客人、組團社、
流量卡／保險／合同贈送 ¥0、香港／珠海住宿、迪士尼／海洋公園、訂單號
`QY+出發日期+101起` 刪號不重用、曾用訂單號、公賬已收款生成 RA 單號、代收款＋代收方式）、
支出記錄（`XO-000000`、供應商／類別名單、負數入應收賬）、會計記錄（應收應付按公司摺疊、
已收／已付 RA–RE／PA–PE 單號、一次過收付款自動分配＋成批撤銷、當天代收框塊＋登記代收彈窗、
按收付方式 A–E 彙總、手動入賬）、總覽、搜尋、CSV 匯出、證明附件上傳（Supabase Storage）。

分別：登入帳號是**電郵＋密碼**（Supabase Auth），沒有管理員／普通用戶角色之分，
所有已登入同事權限相同；開帳號、停用帳號在 Supabase 控制台做，不在系統內。

## 設定步驟（一次過，約 15 分鐘）

### 1. 開免費 Supabase 專案

1. 到 [supabase.com](https://supabase.com) 註冊（可用 GitHub 帳號登入）。
2. **New project**：名稱隨意（例如 `qy`），Database Password 自己設定並記好，
   Region 揀近香港的（例如 Singapore 新加坡），Plan 揀 **Free**。

### 2. 建立資料表

Supabase 控制台左邊 **SQL Editor** → **New query** → 把本資料夾的
[`schema.sql`](schema.sql) 全份貼上 → **Run**。
這會建立所有資料表、流水號函數、預設組團社／支出類別、證明儲存桶，
並開啟 Row Level Security（只有已登入用戶讀寫得到資料）。

### 3. 證明儲存桶（schema.sql 已自動建立）

`schema.sql` 已建立私人儲存桶 `proofs`。如執行時報錯，可手動：
**Storage** → **New bucket** → 名稱 `proofs`，**不要**勾 Public。

### 4. 建立同事帳號 + 關閉公開註冊（重要）

1. **Authentication → Users → Add user → Create new user**：
   逐個同事建立帳號。電郵可以是真電郵，也可以用公司內部格式，
   例如 `kit@qy.local`、`roy@qy.local`（不用真的收到信）。
   密碼自己設定，之後話俾同事知；勾選 **Auto Confirm User**。
2. **Authentication → Sign In / Providers → Email**：
   關閉 **Allow new users to sign up**（不關的話，任何人都可以自己註冊帳號入系統！）。

### 5. 填 config.js

Supabase 控制台 **Project Settings → API**，抄低 **Project URL** 和 **anon public key**，
填入本資料夾 [`config.js`](config.js)：

```js
window.QY_CONFIG = {
  SUPABASE_URL: 'https://你的專案.supabase.co',
  SUPABASE_ANON_KEY: 'eyJ...'   // anon public key，不要填 service_role key！
};
```

anon key 公開是安全的：資料庫已開 Row Level Security，未登入的人讀不到任何資料。
**service_role key 絕對不可放上 GitHub**，它可以繞過所有權限。

### 6. 發布到 GitHub Pages

⚠ 你現有的 `qy-web` 是**私人倉庫**，免費帳號的私人倉庫開不到 GitHub Pages
（要付費計劃）。所以前端要另開一個**公開**倉庫，只放這個資料夾的檔案
（`index.html`、`app.js`、`supabase-api.js`、`recognize.js`、`style.css`、`config.js`）；
公開的只是程式碼和 anon key，**沒有客人資料、沒有密碼**，資料在 Supabase 入面受登入保護。

1. GitHub 開新倉庫，例如 `qy-pages`，揀 **Public**。
2. 把上述 6 個檔案上傳到倉庫根目錄。
3. 倉庫 **Settings → Pages** → Source 揀 **Deploy from a branch** → Branch 揀 `main` / `(root)` → Save。
4. 等一兩分鐘，網址會是 `https://你的用戶名.github.io/qy-pages/`，
   把網址俾同事，用第 4 步的電郵＋密碼登入。

之後改功能：把新版檔案覆蓋上傳到倉庫，Pages 會自動更新。

## 免費版的限制（要同老闆講清楚）

- **Supabase 免費專案一星期無人用會自動暫停**，要入控制台按一下 Resume 先用得返；
  日日有人入單就唔會停。
- **國內訪問速度無保證**：GitHub Pages 和 Supabase 都在國外，國內開有時慢、
  偶爾開唔到；香港伺服器版會穩定好多。
- 免費額度：資料庫 500MB、檔案儲存 1GB、每月流量 5GB——幾位同事入單綽綽有餘，
  證明相片多就留意儲存空間。
- 所有同事權限相同，離職同事要在 Supabase **Authentication → Users** 刪除／停用其帳號。

## 備份與還原

Supabase 免費版**沒有自動備份**。總覽頁底有「備份與還原」：

- **下載備份**：下載一個 JSON 檔（`QY備份-YYYYMMDD-HHmm.json`），包含全部
  訂單、支出、會計記錄、名單及單號流水。建議每星期備份一次，存公司電腦／雲端硬碟。
  證明附件本身在 Storage，備份只記錄檔案名，不包含附件。
- **還原備份**：揀備份檔後會顯示各表筆數同備份時間，確認後**取代全部現時資料**，
  無法復原，還原前請先下載一次現時備份。
- 還原功能要先在 Supabase SQL Editor 執行一次
  [backup-setup.sql](backup-setup.sql)（新專案跑 schema.sql 已包含）。
  未執行就按還原，系統會在刪資料前中止並提示，不會刪走現有資料。

## 搬去香港伺服器版（正式使用）

老闆批准後：買阿里雲／騰訊雲香港輕量伺服器（BGP 線路 2核2G，約 ¥54–56／月），
部署 `qy-web`（步驟見其 README）。資料搬遷：Supabase 控制台
**Table Editor** 逐張表匯出 CSV，或用系統內 CSV 匯出核對；訂單號流水
（`order_number_sequences` 表）要一併搬，確保編號不重用。搬好後同事改用新網址登入，
舊 Supabase 專案可保留作備份，之後再刪除。
