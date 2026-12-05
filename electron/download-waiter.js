import { statSync } from 'node:fs'
import { downloadRequestMatches } from './download-queue.js'

function resolveChain(item) {
  let chain
  let chainKnown = typeof item.getURLChain === 'function'
  try {
    chain = chainKnown ? item.getURLChain() : [item.getURL()]
  } catch {
    chainKnown = false
    try { chain = [item.getURL()] } catch { chain = [] }
  }
  if (!Array.isArray(chain) || chain.length === 0) {
    chainKnown = false
    try { chain = [item.getURL()] } catch { chain = [] }
  }
  return { chain, chainKnown }
}

export function waitForDownload({ session, webContents, url, savePath, timeoutMs = 60_000 }) {
  const pageId = webContents.id
  return new Promise((resolve, reject) => {
    let settled = false
    let activeItem
    let doneHandler
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      session.removeListener('will-download', onWillDownload)
      if (error && activeItem) {
        try {
          if (doneHandler) activeItem.removeListener('done', doneHandler)
          activeItem.cancel()
        } catch {}
      }
      if (error) reject(error)
      else resolve(value)
    }
    const timer = setTimeout(() => finish(new Error('download timed out')), timeoutMs)
    const onWillDownload = (event, item, itemWebContents) => {
      if (!itemWebContents || itemWebContents.id !== pageId) return
      const { chain, chainKnown } = resolveChain(item)
      if (!chainKnown) {
        finish(new Error('download URL chain unavailable'))
        return
      }
      if (!downloadRequestMatches({
        pageId,
        webContentsId: itemWebContents.id,
        url,
        urlChain: chain,
      })) return
      activeItem = item
      session.removeListener('will-download', onWillDownload)
      try { item.setSavePath(savePath) } catch (error) { finish(error); return }
      doneHandler = (_event, state) => {
        if (state !== 'completed') {
          finish(new Error(`download ${state}`))
          return
        }
        let bytes
        try { bytes = item.getTotalBytes() } catch { bytes = -1 }
        if (!Number.isFinite(bytes) || bytes < 0) {
          try { bytes = statSync(savePath).size } catch { bytes = 0 }
        }
        finish(null, { path: savePath, bytes })
      }
      item.once('done', doneHandler)
    }
    session.on('will-download', onWillDownload)
    try {
      webContents.downloadURL(url)
    } catch (error) {
      finish(error)
    }
  })
}