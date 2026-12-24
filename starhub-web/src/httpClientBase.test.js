import {it,expect} from 'vitest'
import {resolveApiBase} from './httpClient'
it('production always defaults to the same-origin API path',()=>{
  expect(resolveApiBase({PROD:true})).toBe('/api')
})
it('local development retains the IPv4 backend default',()=>{
  expect(resolveApiBase({PROD:false})).toBe('http://127.0.0.1:8000')
})
it('deployment and development can explicitly override the base URL',()=>{
  expect(resolveApiBase({PROD:true,VITE_API_BASE_URL:'https://ruiyinchang.com/api'})).toBe('https://ruiyinchang.com/api')
})
