import { api } from './client.js'

export async function fetchHardwareStatus(options = {}) {
  return (await api.get('/hardware/status', options)).data
}

export async function fetchLatestHardwareReading(options = {}) {
  return (await api.get('/hardware/latest', options)).data
}

export async function fetchHardwareHistory({ page = 1, limit = 10, deviceId, ...options } = {}) {
  return (await api.get('/hardware/history', {
    ...options,
    params: { page, limit, ...(deviceId ? { deviceId } : {}) },
  })).data
}

export async function fetchHardwareAnomalyModelInfo(options = {}) {
  return (await api.get('/hardware/anomaly/model-info', options)).data
}

export async function fetchLatestHardwareAnomaly(options = {}) {
  return (await api.get('/hardware/anomaly/latest', options)).data
}
