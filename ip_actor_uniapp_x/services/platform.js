// Explicit method calls let the uni-app x compiler include each platform API.
// Passing the bare global object loses these methods in the H5 tree-shaken build.
export const runtime={
  getStorageSync:key=>uni.getStorageSync(key),
  setStorageSync:(key,value)=>uni.setStorageSync(key,value),
  removeStorageSync:key=>uni.removeStorageSync(key),
  request:options=>uni.request(options),
  reLaunch:options=>uni.reLaunch(options),
  navigateTo:options=>uni.navigateTo(options),
  downloadFile:options=>uni.downloadFile(options),
  openDocument:options=>uni.openDocument(options)
}
