import { createApiClient, getAuthHeaders } from './httpClient'

export const collaborationClient = createApiClient()
const client = collaborationClient
const headers = getAuthHeaders
export const getCollaboration = () => client.get('/collaboration', { headers: headers() })
export const collaborationMutation = (path, body, requestKey) => client.post(`/collaboration/${path}`, { ...body, request_key: requestKey }, { headers: headers() })
export const getCollaborationHistory = (path) => client.get(`/collaboration/${path}/history`, { headers: headers() })
