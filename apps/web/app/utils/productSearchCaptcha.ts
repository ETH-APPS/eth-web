interface Recaptcha {
  ready(callback: () => void): void
  execute(siteKey: string, options: { action: 'product_search' }): Promise<string>
}

const TIMEOUT_MS = 10_000
let scriptReady: Promise<Recaptcha> | undefined

function loadRecaptcha(siteKey: string) {
  if (!scriptReady) {
    const script = document.createElement('script')
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`
    script.async = true

    scriptReady = new Promise<Recaptcha>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer)
        reject(new Error('reCAPTCHA script unavailable'))
      }
      const timer = setTimeout(fail, TIMEOUT_MS)
      script.onerror = fail
      script.onload = () => {
        const api = (window as Window & { grecaptcha?: Recaptcha }).grecaptcha
        if (!api) return fail()
        try {
          api.ready(() => {
            clearTimeout(timer)
            resolve(api)
          })
        }
        catch {
          fail()
        }
      }
      try {
        document.head.append(script)
      }
      catch {
        fail()
      }
    }).catch((error: unknown) => {
      script.remove()
      scriptReady = undefined
      throw error
    })
  }
  return scriptReady
}

export async function prepareProductSearchCaptcha(siteKey: string) {
  if (!siteKey.trim()) return
  await loadRecaptcha(siteKey)
}

export async function getProductSearchToken(siteKey: string, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!siteKey.trim()) throw new Error('reCAPTCHA site key unavailable')

  const api = await loadRecaptcha(siteKey)
  signal.throwIfAborted()

  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const token = await Promise.race([
      api.execute(siteKey, { action: 'product_search' }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('reCAPTCHA execution timed out')), TIMEOUT_MS)
      }),
    ])
    signal.throwIfAborted()
    if (typeof token !== 'string' || !token.trim()) throw new Error('reCAPTCHA token unavailable')
    return token
  }
  finally {
    clearTimeout(timer)
  }
}
