import '@testing-library/jest-dom/vitest'

// jsdom ไม่รองรับเมธอด modal ของ <dialog> จึงจำลองเท่าที่จำเป็นสำหรับเทสต์คอมโพเนนต์
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute('open')
  this.dispatchEvent(new Event('close'))
}
