export function downloadText(title: string, extension: string, text: string, type: string): void {
  const safeName = title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'untitled'
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${safeName}.${extension}`
  link.click()
  URL.revokeObjectURL(url)
}
