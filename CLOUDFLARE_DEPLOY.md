# คู่มือ Deploy IntelVault TH บน Cloudflare Workers + D1 + R2

โครงสร้างนี้รองรับ **2 บทบาท** เต็มรูปแบบ:
- **ผู้ใช้งานทั่วไป (`/`):** แจ้งเบาะแสลับ (ยาเสพติด / โจรกรรมทรัพย์สิน / ข้อมูลผู้กระทำความผิด / ยานพาหนะ / พิกัด GPS) และติดตามรหัสลับได้ทันที **ไม่ต้องล็อกอิน**
- **ผู้ดูแลระบบ (`/admin`):** สำหรับ Admin 1 คน (`somnuek191978@gmail.com`) ดูคลังคดี วิเคราะห์ AI ผังเครือข่าย แผนที่ รายงาน PDF/Word และซิงก์ Google Drive

## ขั้นตอนที่ 1: สร้างทรัพยากรบน Cloudflare
1. **D1 SQL Database** (เมนู *Storage & databases → D1*)
   - ตั้งชื่อ `intelvault-db` (ภูมิภาค APAC)
   - นำค่า `database_id` มาแทนที่ `REPLACE_WITH_YOUR_D1_DATABASE_ID` ในไฟล์ `wrangler.jsonc`
2. **R2 Object Storage** (เมนู *Storage & databases → R2*)
   - ตั้งชื่อ `intelvault-evidence` (ภูมิภาค APAC)
   - **ปล่อยเป็น Private** (ห้ามเปิด Public Access — รูปภาพจะเสิร์ฟผ่าน `/api/evidence/*` เฉพาะ Admin เท่านั้น)
3. **Turnstile** (เมนู *Application security → Turnstile*, ตัวเลือกเสริม)
   - สร้าง Widget โหมด Managed แล้วนำ **Site Key** ไปใส่ใน `VITE_TURNSTILE_SITE_KEY` และ **Secret Key** ใส่ใน Cloudflare Secrets (`TURNSTILE_SECRET_KEY`)

## ขั้นตอนที่ 2: รันคำสั่งสร้างตารางใน D1
```bash
npm run cf:d1:init
# (ตัวเลือก) หากต้องการใส่ข้อมูลตัวอย่างเริ่มต้น 3 คดี + ผังเครือข่าย
npm run cf:d1:seed
```

## ขั้นตอนที่ 3: ตั้งค่า Secrets ใน Cloudflare Workers
ไปที่ Worker → *Settings → Variables and Secrets* (หรือใช้ `npx wrangler secret put <NAME>`):
- `GEMINI_API_KEY` — คีย์ Gemini API (Secret)
- `ADMIN_PASSWORD` — รหัสผ่าน Admin (Secret; *หากเว้นว่างไว้ ระบบจะเปิดหน้าตั้งค่ารหัสผ่านครั้งแรกให้ผู้ดูแลกดตั้งเองและล็อกทันทีเมื่อตั้งเสร็จ*)
- `SESSION_SECRET` — ค่าสุ่มยาวอย่างน้อย 32 ตัวอักษรสำหรับเซ็น Token Session (Secret)
- `LINE_CHANNEL_ACCESS_TOKEN` — (เมื่อต้องการเปิดส่งเข้า LINE อัตโนมัติ)
- `LINE_TARGET_ID` — (User ID หรือ Group ID ปลายทางใน LINE)
- `TURNSTILE_SECRET_KEY` — (เมื่อเปิดใช้ Turnstile)
- `VITE_GOOGLE_MAPS_API_KEY` — ใส่เป็น Build/Runtime Variable และจำกัด HTTP Referrer ใน Google Cloud Console ให้ตรงกับโดเมน Cloudflare ของคุณ

## ขั้นตอนที่ 4: Build และ Deploy
```bash
npm run cf:typecheck
npm run cf:deploy
```

## ขั้นตอนที่ 5 (แนะนำ): เปิด Cloudflare Zero Trust Access ครอบ `/admin`
1. เข้าเมนู **Zero Trust → Access → Applications → Add an application (Self-hosted)**
2. กำหนด Application Path: `/admin` และเพิ่มอีกนโยบายสำหรับ `/api/*` เฉพาะเส้นทาง Admin (ยกเว้น `/api/tips`, `/api/tips/track`, `/api/auth/session`)
3. ตั้ง Policy: **Allow** → Include **Emails** → `somnuek191978@gmail.com`
4. นำค่า **Team Domain** และ **AUD tag** ไปใส่ใน `wrangler.jsonc` (`CF_ACCESS_TEAM_DOMAIN` และ `CF_ACCESS_AUD`) เพื่อเปิดให้ Worker ตรวจสอบ JWT อีกชั้น
