// Prints a PDF exactly as it downloads. On computers the PDF loads into a hidden frame and the
// print dialog opens; phones cannot print from a hidden frame, so the PDF opens in a new tab
// where the phone's own viewer has Print and Share.
export async function printPdf(getBlob) {
  const phone = window.matchMedia('(pointer: coarse)').matches
  // Opened before the download so the browser treats it as a direct click, not a pop-up.
  const tab = phone ? window.open('', '_blank') : null
  let blob
  try {
    blob = await getBlob()
  } catch (err) {
    tab?.close()
    throw err
  }
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
  if (tab) {
    tab.location.href = url
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return
  }
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.src = url
  frame.onload = () => {
    try {
      frame.contentWindow.focus()
      frame.contentWindow.print()
    } catch {
      window.open(url, '_blank')
    }
    // Leave time for the dialog to read the file before cleaning up.
    setTimeout(() => {
      frame.remove()
      URL.revokeObjectURL(url)
    }, 60_000)
  }
  document.body.appendChild(frame)
}
