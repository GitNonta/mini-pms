import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export interface RoomPhoto {
  src: string
  alt: string
}

/**
 * รูปตัวอย่างห้องแยกตามประเภทห้อง — ยังเป็นภาพเดโม เพราะ DIRECT_BOOKING_SPEC.md §133
 * ยังไม่ได้กำหนดว่าเจ้าของจะให้รูปห้องมาจากไหน แค่แทนไฟล์ชื่อเดิมใน public/hotel/rooms/
 * ด้วยภาพถ่ายจริงเมื่อเจ้าของส่งมา (ไม่ต้องแก้โค้ด)
 */
const PHOTOS: Record<string, RoomPhoto[]> = {
  STANDARD: [
    { src: '/hotel/rooms/standard-1.jpg', alt: 'ห้อง Standard เตียงควีนพร้อมโต๊ะเขียนหนังสือริมหน้าต่าง' },
    { src: '/hotel/rooms/standard-2.jpg', alt: 'ห้องน้ำ Standard ฝักบัวกระจกและอ่างล้างหน้าหิน' },
    { src: '/hotel/rooms/standard-3.jpg', alt: 'มุมนั่งเล่นห้อง Standard มองสวนเขตร้อน' },
  ],
  DELUXE: [
    { src: '/hotel/rooms/deluxe-1.jpg', alt: 'ห้อง Deluxe เตียงคิงและมุมนั่งเล่นสองเก้าอี้' },
    { src: '/hotel/rooms/deluxe-2.jpg', alt: 'ห้องน้ำ Deluxe อ่างอาบน้ำติดหน้าต่าง' },
    { src: '/hotel/rooms/deluxe-3.jpg', alt: 'ระเบียงห้อง Deluxe มองสวนปาล์ม' },
  ],
  SUITE: [
    { src: '/hotel/rooms/suite-1.jpg', alt: 'ห้องนั่งเล่น Suite โซฟาผ้าลินินและเก้าอี้หวาย' },
    { src: '/hotel/rooms/suite-2.jpg', alt: 'ห้องนอน Suite เตียงคิงพร้อมโคมไฟทองเหลือง' },
    { src: '/hotel/rooms/suite-3.jpg', alt: 'ห้องน้ำ Suite อ่างหินและอ่างล้างหน้าคู่' },
  ],
}

/** ประเภทห้องที่ยังไม่มีรูปของตัวเองใช้ชุด Standard แทน */
export function roomPhotos(code: string): RoomPhoto[] {
  return PHOTOS[code] ?? PHOTOS.STANDARD
}

const AUTOPLAY_MS = 4000

/**
 * รูปห้อง 3 รูปในการ์ดห้อง: เลื่อนเองช้า ๆ หยุดเมื่อชี้/โฟกัส และคลิกรูปเพื่อเปิดดูเต็มจอ
 * (ลูกศรซ้าย/ขวา, Esc ปิด — ใช้ได้ทั้งในตัวสไลด์และในตัวดูรูปเต็ม)
 * `children` คือเนื้อหาห้อง (ชื่อ ราคา ปุ่มเลือก) ที่วางทับบนรูปเป็นแผงกระจกโปร่งแสง
 */
export default function RoomPhotoStrip({ code, name, children }: { code: string; name: string; children?: ReactNode }) {
  const photos = roomPhotos(code)
  const total = photos.length
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [viewerOpen, setViewerOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const go = (step: number) => setIndex((current) => (current + step + total) % total)

  useEffect(() => {
    if (paused || viewerOpen || total < 2) return
    // ผู้ใช้ที่ปิดแอนิเมชันไม่ควรถูกรูปเลื่อนใส่
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setIndex((current) => (current + 1) % total), AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [paused, viewerOpen, total])

  // ตัวดูรูปเต็ม: Esc ปิด, ลูกศรเลื่อนรูป, ล็อกการเลื่อนหน้า และคืนโฟกัสกลับไปที่รูปในการ์ด
  useEffect(() => {
    if (!viewerOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setViewerOpen(false)
        triggerRef.current?.focus()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        setIndex((current) => (current + 1) % total)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setIndex((current) => (current - 1 + total) % total)
      }
    }
    const previousOverflow = document.body.style.overflow
    document.addEventListener('keydown', onKeyDown)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [viewerOpen, total])

  const closeViewer = () => {
    setViewerOpen(false)
    triggerRef.current?.focus()
  }

  const viewer = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`รูป ${name}`}
      className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm"
      onClick={closeViewer}
    >
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 text-white sm:px-5">
        <p className="text-[12.5px] font-medium">
          {index + 1} / {total} · {photos[index].alt}
        </p>
        <button
          type="button"
          aria-label="ปิดรูปเต็ม"
          onClick={(event) => {
            event.stopPropagation()
            closeViewer()
          }}
          className="grid size-9 shrink-0 place-items-center rounded-full border border-white/35 bg-white/10 text-base leading-none text-white transition-colors hover:bg-white/20"
        >
          ✕
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-2 sm:px-14">
        <img
          src={photos[index].src}
          alt={photos[index].alt}
          onClick={(event) => event.stopPropagation()}
          className="max-h-full max-w-full rounded-lg object-contain shadow-lift"
        />
        <button
          type="button"
          aria-label="รูปก่อนหน้า"
          onClick={(event) => {
            event.stopPropagation()
            go(-1)
          }}
          className="absolute left-2 grid size-10 place-items-center rounded-full border border-white/35 bg-black/40 text-xl leading-none text-white backdrop-blur-sm transition-colors hover:bg-black/60 sm:left-3"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="รูปถัดไป"
          onClick={(event) => {
            event.stopPropagation()
            go(1)
          }}
          className="absolute right-2 grid size-10 place-items-center rounded-full border border-white/35 bg-black/40 text-xl leading-none text-white backdrop-blur-sm transition-colors hover:bg-black/60 sm:right-3"
        >
          ›
        </button>
      </div>

      <p className="pb-3 text-center text-[11px] text-white/70">คลิกพื้นหลังหรือกด Esc เพื่อปิด</p>
    </div>
  )

  return (
    <div
      className="relative aspect-[4/3] overflow-hidden bg-canvas sm:aspect-[16/10]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {photos.map((photo, photoIndex) => (
        <img
          key={photo.src}
          src={photo.src}
          alt={photoIndex === index ? photo.alt : ''}
          aria-hidden={photoIndex === index ? undefined : true}
          className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ${
            photoIndex === index ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}

      <button
        ref={triggerRef}
        type="button"
        aria-label={`ดูรูป ${name} ขนาดเต็ม`}
        onClick={() => setViewerOpen(true)}
        className="group absolute inset-0 cursor-zoom-in focus-visible:outline-offset-[-4px]"
      >
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm transition-colors group-hover:bg-black/65">
          ดูรูปเต็ม
        </span>
      </button>

      <div className="pointer-events-none absolute right-2 top-2 z-10 rounded-full bg-black/40 px-2 py-0.5 text-[11px] tabular-nums text-white backdrop-blur-sm">
        {index + 1} / {total}
      </div>

      {/* เนื้อหาลอยบนรูปโดยไม่มีพื้นหลังกล่อง: ตัวอักษรจึงต้องเด่นกว่ารูปด้วยน้ำหนักและเงา */}
      <div className="absolute inset-x-2 bottom-2 z-20 p-2 text-white [text-shadow:0_1px_1px_rgb(0_0_0/0.95),0_2px_5px_rgb(0_0_0/0.8),0_0_18px_rgb(0_0_0/0.6)] [&_p]:[-webkit-text-stroke:0.5px_rgb(0_0_0/0.55)] [&_p]:[paint-order:stroke_fill]">
        {children}

        <div className="mt-2.5 flex justify-center">
          <div className="flex items-center gap-1.5 rounded-full bg-black/30 px-2 py-1 backdrop-blur-sm">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo.src}
                type="button"
                aria-label={`ไปรูปที่ ${photoIndex + 1} ของ ${name}`}
                aria-current={photoIndex === index ? 'true' : undefined}
                onClick={() => setIndex(photoIndex)}
                className={`h-1.5 rounded-full transition-all ${
                  photoIndex === index ? 'w-5 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/80'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {viewerOpen && createPortal(viewer, document.body)}
    </div>
  )
}
