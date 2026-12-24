export function onLoad(callback) { callback(globalThis.__pageOptions || {}) }
export function onShareAppMessage(callback) { globalThis.__friendShare=callback }
export function onShareTimeline(callback) { globalThis.__timelineShare=callback }
export function onShow(callback) { (globalThis.__onShowCallbacks ||= []).push(callback) }
