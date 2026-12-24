export const flowLabels = [
  ['立项','填参数'], ['速算','出保本'], ['自检','过红线'], ['评分','艺人榜'],
  ['报批','卡节点'], ['开票','规则触发'], ['执行','现场记录'], ['复盘','回写模型'],
]

// The mobile Pen has a different numbering for equivalent screens.
export const mobileFlow = ['B02','B04','B05','B19','B28','B30','B10','B39']
const mobileAliases = {
  B01:'B02', B03:'B02', B11:'B02', B12:'B02', B27:'B02', B29:'B02',
  B13:'B05', B24:'B39', B32:'B30', B36:'B10',
}
export function mobileFlowStep(code) {
  const normalized = code.replace(/D$|F\d+$|V\d+$/,'').replace(/^B02[a-d]$/,'B02')
  return mobileFlow.indexOf(mobileAliases[normalized] || normalized) + 1
}

export function resolveFlowStep(targets, destination, requested, fallback) {
  const step = Number(requested)
  return Number.isInteger(step) && step >= 1 && step <= targets.length &&
    targets[step - 1] === destination ? step : fallback
}

export function withFlowStep(path, step) {
  if (!step) return path
  const [pathname, query] = path.split('?')
  const params = new URLSearchParams(query)
  params.set('step', String(step))
  return pathname + '?' + params.toString()
}
