export const name = 'example-adapter'
export const inject = ['siteAdapters']

/**
 * Minimal business plugin: every Example-Domain-specific rule (URL match,
 * extraction selectors, columns, quick action) lives in this directory. The
 * platform and the Electron shell only see the SiteAdapter contract.
 */
export function apply(ctx) {
  const adapter = {
    id: 'example',
    displayName: 'Example 示例页',

    matchUrl(url) {
      try {
        const parsed = new URL(url)
        return parsed.hostname === 'example.com' || parsed.hostname === 'www.example.com'
      } catch {
        return false
      }
    },

    async checkSession() {
      // Public page; no login wall. Stage 3 adapters return needs-human here.
      return { status: 'valid' }
    },

    getResultSchema() {
      return {
        title: 'Example 页面字段',
        columns: [
          { key: 'field', label: '字段' },
          { key: 'value', label: '值' },
        ],
      }
    },

    getQuickActions() {
      return [{
        id: 'extract-example',
        label: '提取 Example 页面',
        prompt: '先打开 https://example.com，然后调用 example_extract 提取页面标题和正文。',
      }]
    },

    async extract(page) {
      const data = await page.evaluate(`(() => {
        const link = document.querySelector('a');
        const paragraphs = [...document.querySelectorAll('p')]
          .map(node => node.innerText.trim())
          .filter(Boolean);
        return {
          title: document.title,
          heading: document.querySelector('h1')?.innerText?.trim() ?? '',
          paragraphs,
          linkText: link?.innerText?.trim() ?? '',
          linkHref: link?.href ?? '',
        };
      })()`)
      return {
        rows: [
          { field: '标题', value: data.title },
          { field: '主标题', value: data.heading },
          { field: '正文', value: data.paragraphs.join(' | ') },
          { field: '链接', value: data.linkHref ? `${data.linkText} (${data.linkHref})` : data.linkText },
        ].filter(row => row.value !== ''),
      }
    },

    registerTools(scoped) {
      scoped.registerExtractTool({
        name: 'extract',
        description: 'Extract the current Example Domain page title, heading, paragraphs and first link as key/value rows.',
      })
    },
  }

  const dispose = ctx.siteAdapters.register(adapter)
  ctx.effect(() => dispose, 'example-adapter: registration')
  process.stderr.write('[example-adapter] registered\n')
}