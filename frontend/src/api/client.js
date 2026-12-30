import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:5000/api',
  timeout: 15000,
  headers: { Accept: 'application/json' },
})

export function apiErrorMessage(error) {
  return error.response?.data?.error?.message
    || error.response?.data?.detail?.message
    || error.response?.data?.message
    || (error.code === 'ECONNABORTED' ? 'The API request timed out.' : 'The API could not be reached.')
}
