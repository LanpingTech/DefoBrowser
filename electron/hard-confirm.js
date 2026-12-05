const SENSITIVE_PATTERN = /(?:支付|付款|结账|下单|购买|提交订单|确认提交|删除|注销|解绑|发送邮件|转账|汇款|充值|提现|安装|卸载|授权登录|输入密码|pay|checkout|submit|delete|remove|send|transfer|install|uninstall|login|signin|password)/i
const TEXT_FIELDS = ['text', 'label', 'name', 'selector', 'value', 'placeholder', 'url', 'script', 'target']

function fieldsText(args) {
  if (!args || typeof args !== 'object') return ''
  return TEXT_FIELDS.map(key => (typeof args[key] === 'string' ? args[key] : '')).filter(Boolean).join(' ')
}

export function hardConfirmAction(tool, args, categories = [], label = '') {
  if (categories.includes('execute')) return { required: true, reason: '执行脚本必须人工确认' }
  if (categories.includes('download')) return { required: true, reason: '下载文件必须人工确认' }
  if (categories.includes('upload')) return { required: true, reason: '上传文件必须人工确认' }
  if (tool === 'browser_batch') {
    const steps = Array.isArray(args?.steps) ? args.steps : []
    for (const step of steps) {
      const next = hardConfirmAction(step?.tool, step?.args, categoriesOfStep(step), '')
      if (next.required) return next
    }
  }
  const text = `${label} ${fieldsText(args)}`.trim()
  const match = text.match(SENSITIVE_PATTERN)
  if (match && /^(?:browser_click|browser_click_ref|browser_double_click|browser_fill|browser_type|browser_select_option)$/.test(tool)) {
    return { required: true, reason: `敏感页面操作：${match[0]}` }
  }
  return { required: false, reason: '' }
}

function categoriesOfStep(step) {
  const tool = String(step?.tool ?? '')
  if (tool === 'browser_execute') return ['execute']
  if (tool === 'browser_download') return ['download']
  if (tool === 'browser_upload_file') return ['upload']
  return []
}