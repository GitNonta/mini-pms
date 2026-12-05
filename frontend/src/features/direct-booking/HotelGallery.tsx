import { useEffect, useState, type ReactNode } from 'react'

interface Slide {
  src: string
  alt: string
  caption: string
}

/**
 * รูปตัวอย่างโรงแรม — ยังเป็นภาพสร้างขึ้นเพื่อเดโม เพราะ DIRECT_BOOKING_SPEC.md §133
 * ยังไม่ได้กำหนดว่าเจ้าของจะให้รูป/คำอธิบายห้องมาจากไหน ให้แทนที่ไฟล์ใน public/hotel/
 * ด้วยภาพถ่ายจริงของโรงแรมเมื่อเจ้าของส่งมา (ชื่อไฟล์เดิมไม่ต้องแก้โค้ด)
 */
const SLIDES: Slide[] = [
  { src: '/hotel/exterior.jpg', alt: 'อาคาร Mini Hotel ยามเย็น มองจากถนน', caption: 'อาคารหลักยามเย็น · เดินถึงตลาดกลางคืน' },
  { src: '/hotel/lobby.jpg', alt: 'ล็อบบี้พร้อมเคาน์เตอร์ไม้เต็งและเก้าอี้หวาย', caption: 'ล็อบบี้ · เคาน์เตอร์ต้อนรับเปิด 24 ชั่วโมง' },
  { src: '/hotel/room.jpg', alt: 'ห้องพักเตียงคู่ หน้าต่างมองสวน', caption: 'Standard / Deluxe / Suite' },
  { src: '/hotel/pool.jpg', alt: 'สระว่ายน้ำกลางโรงแรมพร้อมเตียงอาบแดด', caption: 'สระว่ายน้ำกลางโรงแรม ใต้ร่มไม้' },
]

const AUTOPLAY_MS = 6000

/**
 * สไลด์พรีวิวโรงแรม: ปุ่มก่อนหน้า/ถัดไป จุดนำทาง ลูกศรคีย์บอร์ด และเลื่อนเองแบบหยุดเมื่อชี้/โฟกัส
 * `children` ถูกวางต่อท้ายใน card เดียวกัน — หน้า /book ใช้ใส่แถบค้นหาวันเข้าพัก
 */
export default function HotelGallery({ heading, children }: { heading?: ReactNode; children?: ReactNode }) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const total = SLIDES.length

  const go = (step: number) => setIndex((current) => (current + step + total) % total)

  useEffect(() => {
    if (paused || total < 2) return
    // ผู้ใช้ที่ปิดแอนิเมชันไม่ควรถูกรูปเลื่อนใส่ ให้เลื่อนเองเฉพาะเมื่อระบบไม่ได้ขอ reduce motion
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setIndex((current) => (current + 1) % total), AUTOPLAY_MS)
    return () => clearInterval(timer)
  }, [paused, total])

  return (
    <section
      aria-label="ภาพโรงแรม"
      aria-roledescription="carousel"
      className="relative mt-5 overflow-hidden rounded-card border border-line bg-sheet shadow-card"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          go(-1)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          go(1)
        }
      }}
    >
      {/* มือถือต้องสูงพอให้หัวเรื่องและฟอร์มค้นหาอยู่บนภาพได้ — จอใหญ่กลับไปใช้สัดส่วนเดิม */}
      <div className="relative h-[clamp(400px,80vw,470px)] overflow-hidden bg-canvas sm:aspect-[16/9] sm:h-auto lg:aspect-auto lg:h-[clamp(260px,28vw,420px)]">
        {SLIDES.map((slide, slideIndex) => (
          <img
            key={slide.src}
            src={slide.src}
            alt={slideIndex === index ? slide.alt : ''}
            aria-hidden={slideIndex === index ? undefined : true}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-500 ${
              slideIndex === index ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}

        {/* เฉดเงาโปร่งแสงด้านบน เพื่อให้ชื่อโรงแรมและหัวข้ออ่านออกบนรูปสว่าง โดยไม่ต้องมีกล่องพื้นหลัง */}
        {heading && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 z-[1] h-3/5 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
            <div className="absolute inset-x-4 top-3 z-10 mx-auto max-w-[min(100%,44rem)] text-center text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.9),0_2px_12px_rgb(0_0_0/0.6)] sm:inset-x-6 sm:top-5">
              {heading}
            </div>
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-black/65 via-black/20 to-transparent p-3 pt-12">
          <p className="text-[12.5px] font-medium text-white drop-shadow-sm">{SLIDES[index].caption}</p>
          <p className="shrink-0 text-[11px] tabular-nums text-white/80">
            {index + 1} / {total}
          </p>
        </div>

        <button
          type="button"
          aria-label="ภาพก่อนหน้า"
          onClick={() => go(-1)}
          className="absolute left-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-white/40 bg-black/30 text-lg leading-none text-white backdrop-blur-sm transition-colors hover:bg-black/50"
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="ภาพถัดไป"
          onClick={() => go(1)}
          className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-white/40 bg-black/30 text-lg leading-none text-white backdrop-blur-sm transition-colors hover:bg-black/50"
        >
          ›
        </button>
      </div>

      <div className="flex items-center justify-center gap-1.5 px-3 py-2.5 lg:absolute lg:inset-x-4 lg:bottom-3.5 lg:z-10 lg:bg-transparent lg:px-0 lg:py-0">
        {SLIDES.map((slide, slideIndex) => (
          <button
            key={slide.src}
            type="button"
            aria-label={`ไปภาพที่ ${slideIndex + 1}`}
            aria-current={slideIndex === index ? 'true' : undefined}
            onClick={() => setIndex(slideIndex)}
            className={`h-1.5 rounded-full transition-all ${
              slideIndex === index
                ? 'w-6 bg-brand'
                : 'w-1.5 bg-line-strong hover:bg-ink-mute/50 lg:bg-white/55 lg:hover:bg-white/80'
            }`}
          />
        ))}
      </div>

      {children && (
        <div className="absolute inset-x-3 top-1/2 z-10 -translate-y-1/2 rounded-card border border-white/25 bg-transparent p-3 backdrop-blur-[2px] sm:inset-x-5 sm:bg-white/15 sm:shadow-lift sm:backdrop-blur-md lg:left-1/2 lg:w-[min(92%,46rem)] lg:-translate-x-1/2 lg:p-3.5">
          {children}
        </div>
      )}
    </section>
  )
}
