import '@testing-library/jest-dom/vitest'
import { createElement } from 'react'
import { vi } from 'vitest'

// ไอคอนโหลดจาก Iconify Public API แบบ async; บน CI ที่ออกเน็ตไม่ได้ callback จะมาถึงหลัง
// jsdom ถูกทำลาย ทำให้เกิด unhandled "window is not defined" แล้ว job ล้มทั้งที่เทสต์ผ่าน
// เทสต์ไม่ต้องใช้ SVG จริง จึงแทน Icon ด้วย span เปล่า (ไม่มีเทสต์ไหน assert ตัวไอคอน)
vi.mock('@iconify/react', () => ({
  Icon: ({ icon }: { icon?: string }) => createElement('span', { 'data-iconify': icon }),
}))

// jsdom ไม่รองรับเมธอด modal ของ <dialog> จึงจำลองเท่าที่จำเป็นสำหรับเทสต์คอมโพเนนต์
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}
