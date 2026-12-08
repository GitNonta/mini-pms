-- ระบบแก้ไขห้อง: ชื่อห้อง (เลขห้อง), ประเภทห้อง (ชื่อ+ราคา) และจำนวนแขกสูงสุดที่รองรับ
-- จำนวนแขกเริ่มต้น 2 คน: ตรงกับข้อจำกัด guest_count ที่ระบบเดิมรับ (ห้องพื้นฐานพักได้ 2 คน)
ALTER TABLE "room_types" ADD COLUMN "max_guests" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "rooms" ADD COLUMN "max_guests" INTEGER NOT NULL DEFAULT 2;

-- จำนวนแขกต่อห้องต้องเป็นบวก (อย่างน้อย 1 คน) สอดคล้อง guest_count >= 1 ของการจอง
ALTER TABLE "room_types" ADD CONSTRAINT "room_types_max_guests_check" CHECK ("max_guests" >= 1);
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_max_guests_check" CHECK ("max_guests" >= 1);
