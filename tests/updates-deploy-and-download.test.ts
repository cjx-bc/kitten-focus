import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

const ROOT = path.resolve(__dirname, '..')
const NGINX_CONF_PATH = path.join(ROOT, 'deploy', 'updates', 'nginx.conf')
const COMPOSE_YAML_PATH = path.join(ROOT, 'deploy', 'updates', 'compose.yaml')
const DOWNLOAD_JS_PATH = path.join(ROOT, 'deploy', 'landing', 'download.js')
const LANDING_HTML_PATH = path.join(ROOT, 'deploy', 'landing', 'index.html')

interface NginxLocation {
  matcher: string
  directives: string[]
  addHeaders: string[]
  returns: string[]
}

interface NginxServer {
  listens: string[]
  serverNames: string[]
  addHeaders: string[]
  returns: string[]
  locations: NginxLocation[]
}

function stripNginxComments(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*#.*$/, ''))
    .join('\n')
}

function extractBalancedBlock(
  source: string,
  openBraceIndex: number,
): { body: string; endIndex: number } {
  let depth = 0
  for (let i = openBraceIndex; i < source.length; i++) {
    const ch = source[i]
    if (ch === '{') depth++
    else if (ch === '}') {
      depth--
      if (depth === 0) {
        return {
          body: source.slice(openBraceIndex + 1, i),
          endIndex: i,
        }
      }
    }
  }
  throw new Error('Unbalanced brace in nginx.conf')
}

function collectTopLevelDirectives(blockBody: string): string[] {
  const directives: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < blockBody.length; i++) {
    const ch = blockBody[i]
    if (ch === '{') {
      depth++
      current = ''
      continue
    }
    if (ch === '}') {
      depth--
      current = ''
      continue
    }
    if (depth === 0) {
      if (ch === ';') {
        const trimmed = current.trim().replace(/\s+/g, ' ')
        if (trimmed) directives.push(trimmed)
        current = ''
      } else {
        current += ch
      }
    }
  }
  return directives
}

function parseNginxServers(source: string): NginxServer[] {
  const clean = stripNginxComments(source)
  const servers: NginxServer[] = []
  let index = 0
  while (index < clean.length) {
    const match = /\bserver\s*\{/g
    match.lastIndex = index
    const found = match.exec(clean)
    if (!found) break
    const openBrace = found.index + found[0].length - 1
    const { body, endIndex } = extractBalancedBlock(clean, openBrace)
    index = endIndex + 1

    const topDirectives = collectTopLevelDirectives(body)
    const locations: NginxLocation[] = []
    let locIndex = 0
    while (locIndex < body.length) {
      const locRe = /\blocation\s+([^{}]+?)\s*\{/g
      locRe.lastIndex = locIndex
      const locMatch = locRe.exec(body)
      if (!locMatch) break
      const locBrace = locMatch.index + locMatch[0].length - 1
      const locBlock = extractBalancedBlock(body, locBrace)
      locIndex = locBlock.endIndex + 1
      const locDirectives = collectTopLevelDirectives(locBlock.body)
      locations.push({
        matcher: locMatch[1].trim().replace(/\s+/g, ' '),
        directives: locDirectives,
        addHeaders: locDirectives.filter((d) => d.startsWith('add_header ')),
        returns: locDirectives.filter((d) => d.startsWith('return ')),
      })
    }

    const serverNameDirective = topDirectives.find((d) => d.startsWith('server_name '))
    servers.push({
      listens: topDirectives
        .filter((d) => d.startsWith('listen '))
        .map((d) => d.slice('listen '.length)),
      serverNames: serverNameDirective
        ? serverNameDirective.slice('server_name '.length).split(/\s+/).filter(Boolean)
        : [],
      addHeaders: topDirectives.filter((d) => d.startsWith('add_header ')),
      returns: topDirectives.filter((d) => d.startsWith('return ')),
      locations,
    })
  }
  return servers
}

function effectiveAddHeaders(server: NginxServer, location: NginxLocation): string[] {
  // Nginx inheritance rule: any add_header in a location overrides all server-level add_header directives.
  return location.addHeaders.length > 0 ? location.addHeaders : server.addHeaders
}

function hasHeader(headers: string[], name: string, requiredToken: string): boolean {
  const lowerName = name.toLowerCase()
  const lowerToken = requiredToken.toLowerCase()
  return headers.some((directive) => {
    const lower = directive.toLowerCase()
    return lower.startsWith(`add_header ${lowerName} `) && lower.includes(lowerToken)
  })
}

describe('updates nginx & docker compose deployment hardening', () => {
  it('preserves Strict-Transport-Security and X-Content-Type-Options: nosniff on every HTTPS location', () => {
    const nginxConf = fs.readFileSync(NGINX_CONF_PATH, 'utf8')
    const servers = parseNginxServers(nginxConf)
    const httpsServers = servers.filter((s) => s.listens.some((l) => l.startsWith('443')))

    expect(httpsServers).toHaveLength(3)
    for (const server of httpsServers) {
      expect(server.locations.length).toBeGreaterThan(0)
      for (const location of server.locations) {
        const headers = effectiveAddHeaders(server, location)
        expect(
          hasHeader(headers, 'Strict-Transport-Security', 'max-age=604800'),
          `${server.serverNames.join(',')} location "${location.matcher}" missing HSTS`,
        ).toBe(true)
        expect(
          hasHeader(headers, 'X-Content-Type-Options', 'nosniff'),
          `${server.serverNames.join(',')} location "${location.matcher}" missing nosniff`,
        ).toBe(true)
      }
    }
  })

  it('rejects unknown hosts on port 80 with 444 and limits 308 redirects to trusted hostnames', () => {
    const nginxConf = fs.readFileSync(NGINX_CONF_PATH, 'utf8')
    const servers = parseNginxServers(nginxConf)
    const httpServers = servers.filter((s) =>
      s.listens.some((l) => l === '80' || l.startsWith('80 ')),
    )

    const defaultServer = httpServers.find((s) =>
      s.listens.some((l) => /\bdefault_server\b/.test(l)),
    )
    expect(defaultServer).toBeDefined()
    expect(
      defaultServer!.returns.some((r) => r === 'return 444') ||
        defaultServer!.locations.some(
          (loc) => loc.matcher === '/' && loc.returns.includes('return 444'),
        ),
    ).toBe(true)
    expect(
      defaultServer!.returns.some((r) => r.includes('308')) ||
        defaultServer!.locations.some((loc) => loc.returns.some((r) => r.includes('308'))),
    ).toBe(false)

    const redirectServers = httpServers.filter((s) =>
      s.locations.some((loc) => loc.returns.some((r) => r.startsWith('return 308 '))),
    )
    expect(redirectServers).toHaveLength(1)
    expect(redirectServers[0].listens.some((l) => /\bdefault_server\b/.test(l))).toBe(false)
    expect(redirectServers[0].serverNames).toEqual([
      '47.251.9.162',
      'focus.linma.asia',
      'download-focus.linma.asia',
    ])
  })

  it('aligns docker compose healthcheck with a reachable port-80 /health endpoint', () => {
    const nginxConf = fs.readFileSync(NGINX_CONF_PATH, 'utf8')
    const composeYaml = fs.readFileSync(COMPOSE_YAML_PATH, 'utf8')

    const urlMatch = composeYaml.match(/http:\/\/127\.0\.0\.1([^\s'"]+)/)
    expect(urlMatch).not.toBeNull()
    expect(urlMatch![1]).toBe('/health')

    const servers = parseNginxServers(nginxConf)
    const httpServers = servers.filter((s) =>
      s.listens.some((l) => l === '80' || l.startsWith('80 ')),
    )
    const loopbackHandler =
      httpServers.find((s) => s.serverNames.includes('127.0.0.1')) ||
      httpServers.find((s) => s.listens.some((l) => /\bdefault_server\b/.test(l)))

    expect(loopbackHandler).toBeDefined()
    const healthLoc = loopbackHandler!.locations.find((loc) => loc.matcher === '= /health')
    expect(healthLoc).toBeDefined()
    expect(healthLoc!.returns.some((r) => r.startsWith('return 200'))).toBe(true)
  })
})

interface FakeElement {
  id: string
  href: string
  download: string
  hidden: boolean
  textContent: string
  value: number
  attributes: Record<string, string>
  listeners: Record<string, Array<(ev: FakeClickEvent) => unknown>>
  clicked: boolean
  setAttribute: (name: string, val: string) => void
  removeAttribute: (name: string) => void
  addEventListener: (type: string, fn: (ev: FakeClickEvent) => unknown) => void
  dispatchClick: () => FakeClickEvent
  click: () => void
}

interface FakeClickEvent {
  defaultPrevented: boolean
  preventDefault: () => void
}

function makeElement(id: string, href = ''): FakeElement {
  const el: FakeElement = {
    id,
    href,
    download: '',
    hidden: id === 'cancel-download' || id === 'download-progress',
    textContent: '',
    value: 0,
    attributes: {},
    listeners: {},
    clicked: false,
    setAttribute(name, val) {
      this.attributes[name] = val
    },
    removeAttribute(name) {
      delete this.attributes[name]
    },
    addEventListener(type, fn) {
      this.listeners[type] = this.listeners[type] || []
      this.listeners[type].push(fn)
    },
    dispatchClick() {
      const ev: FakeClickEvent = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true
        },
      }
      for (const fn of this.listeners.click || []) {
        fn(ev)
      }
      return ev
    },
    click() {
      this.clicked = true
    },
  }
  return el
}

async function flushAsync() {
  for (let i = 0; i < 12; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function setupDownloadHarness(
  fetchImpl: (
    url: string,
    helpers: { networkError: (message: string) => Error },
  ) => Promise<unknown>,
) {
  const landingHtml = fs.readFileSync(LANDING_HTML_PATH, 'utf8')
  const staticMainHref = landingHtml.match(/id="download-main"[\s\S]*?href="([^"]+)"/)?.[1] || ''
  const staticSecondaryHref =
    landingHtml.match(/id="download-secondary"[\s\S]*?href="([^"]+)"/)?.[1] || ''
  const staticBackupHref =
    landingHtml.match(/id="backup-download"[\s\S]*?href="([^"]+)"/)?.[1] || ''

  const main = makeElement('download-main', staticMainHref)
  const secondary = makeElement('download-secondary', staticSecondaryHref)
  const backup = makeElement('backup-download', staticBackupHref)
  const status = makeElement('download-status')
  const progress = makeElement('download-progress')
  const cancel = makeElement('cancel-download')
  const github = makeElement('github-download')
  const notes = makeElement('release-notes')
  const versionEls = [makeElement('v1'), makeElement('v2')]
  const sizeEls = [makeElement('s1')]
  const createdAnchors: FakeElement[] = []

  const byId: Record<string, FakeElement> = {
    'download-main': main,
    'download-secondary': secondary,
    'backup-download': backup,
    'download-status': status,
    'download-progress': progress,
    'cancel-download': cancel,
    'github-download': github,
    'release-notes': notes,
  }

  const windowObj = {
    crypto: {
      subtle: {
        digest: async (_algo: string, data: ArrayBuffer) => {
          const buf = createHash('sha256').update(Buffer.from(data)).digest()
          return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
        },
      },
    },
    AbortSignal: {
      timeout: (ms: number) => AbortSignal.timeout(ms),
    },
  }

  const sandbox: Record<string, unknown> = {
    window: windowObj,
    crypto: windowObj.crypto,
    AbortSignal,
    AbortController,
    Blob: class FakeBlob {
      bytes: Uint8Array
      constructor(chunks: Uint8Array[]) {
        this.bytes = Buffer.concat(chunks)
      }
      async arrayBuffer() {
        return this.bytes.buffer.slice(
          this.bytes.byteOffset,
          this.bytes.byteOffset + this.bytes.byteLength,
        )
      }
    },
    URL: {
      createObjectURL: () => 'blob:fake-apk',
      revokeObjectURL: () => {},
    },
    fetch: (url: string) =>
      fetchImpl(url, {
        networkError: (message: string) => {
          const RealmTypeError = vm.runInContext('TypeError', context) as typeof TypeError
          return new RealmTypeError(message)
        },
      }),
    setTimeout,
    clearTimeout,
    document: {
      getElementById: (id: string) => byId[id] || null,
      querySelectorAll: (selector: string) => {
        if (selector === '[data-version]') return versionEls
        if (selector === '[data-size]') return sizeEls
        return []
      },
      createElement: () => {
        const anchor = makeElement('created-anchor')
        createdAnchors.push(anchor)
        return anchor
      },
    },
  }

  const context = vm.createContext(sandbox)
  const source = fs.readFileSync(DOWNLOAD_JS_PATH, 'utf8')
  vm.runInContext(source, context)

  return {
    main,
    secondary,
    backup,
    status,
    progress,
    cancel,
    createdAnchors,
    staticMainHref,
    staticSecondaryHref,
  }
}

describe('landing download.js fallback behavior', () => {
  it('does not generate duplicate fallback URLs when downloadUrls is absent for a GitHub single-link manifest', async () => {
    const payload = Buffer.from('fake-apk-bytes')
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const requestedUrls: string[] = []
    const singleUrl =
      'https://github.com/cjx-bc/kitten-focus/releases/download/v0.3.2/xiaomao-focus-0.3.2-debug.apk'

    const harness = setupDownloadHarness(async (url, { networkError }) => {
      requestedUrls.push(url)
      if (url === '/updates/stable.json') {
        return {
          ok: true,
          json: async () => ({
            schemaVersion: 1,
            release: {
              applicationId: 'com.xiaomao.focus',
              versionName: '0.3.2',
              url: singleUrl,
              size: payload.length,
              sha256,
              notes: 'release notes',
            },
          }),
        }
      }
      throw networkError('network down')
    })

    await flushAsync()
    const clickEvent = harness.main.dispatchClick()
    await flushAsync()

    expect(clickEvent.defaultPrevented).toBe(true)
    expect(requestedUrls.filter((u) => u === singleUrl)).toHaveLength(1)
  })

  it('derives distinct IP fallback URL when downloadUrls is absent and url uses download-focus.linma.asia', async () => {
    const payload = Buffer.from('valid-apk-payload')
    const sha256 = createHash('sha256').update(payload).digest('hex')
    const requestedUrls: string[] = []
    const domainUrl = 'https://download-focus.linma.asia/releases/xiaomao-focus-0.3.2-debug.apk'
    const ipUrl = 'https://47.251.9.162/releases/xiaomao-focus-0.3.2-debug.apk'

    const harness = setupDownloadHarness(async (url, { networkError }) => {
      requestedUrls.push(url)
      if (url === '/updates/stable.json') {
        return {
          ok: true,
          json: async () => ({
            schemaVersion: 1,
            release: {
              applicationId: 'com.xiaomao.focus',
              versionName: '0.3.2',
              url: domainUrl,
              size: payload.length,
              sha256,
              notes: 'release notes',
            },
          }),
        }
      }
      if (url === domainUrl) {
        throw networkError('domain blocked')
      }
      return {
        ok: true,
        body: {
          getReader() {
            let done = false
            return {
              read: async () => {
                if (done) return { done: true, value: undefined }
                done = true
                return { done: false, value: new Uint8Array(payload) }
              },
            }
          },
        },
      }
    })

    await flushAsync()
    const clickEvent = harness.main.dispatchClick()
    await flushAsync()

    expect(clickEvent.defaultPrevented).toBe(true)
    expect(requestedUrls).toEqual(['/updates/stable.json', domainUrl, ipUrl])
    expect(harness.createdAnchors).toHaveLength(1)
    expect(harness.status.textContent).toContain('安装包已校验')
  })

  it('does not block static href navigation when loadRelease fails', async () => {
    const harness = setupDownloadHarness(async () => ({
      ok: false,
      status: 503,
    }))

    await flushAsync()

    expect(harness.status.textContent).toBe('版本信息暂时无法读取，仍可直接下载安装包。')

    const mainClick = harness.main.dispatchClick()
    const secondaryClick = harness.secondary.dispatchClick()

    expect(mainClick.defaultPrevented).toBe(false)
    expect(secondaryClick.defaultPrevented).toBe(false)
    expect(harness.main.href).toBe(harness.staticMainHref)
    expect(harness.secondary.href).toBe(harness.staticSecondaryHref)
  })
})
