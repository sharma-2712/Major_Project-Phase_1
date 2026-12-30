const path = require('node:path')
const dotenv = require('dotenv')
const mongoose = require('mongoose')

dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true })

let connectionError = null
let pingOk = false
let configured = false

function safeErrorMessage(error) {
  const candidates = [error, error?.cause, error?.reason, error?.reason?.cause].filter(Boolean)
  const names = candidates.map((item) => String(item.name || '')).filter((value) => /^[A-Za-z][A-Za-z0-9]{0,50}$/.test(value))
  const codes = candidates.map((item) => String(item.code || '')).filter((value) => /^[A-Za-z0-9_-]{1,32}$/.test(value))
  const codeNames = candidates.map((item) => String(item.codeName || '')).filter((value) => /^[A-Za-z][A-Za-z0-9]{0,50}$/.test(value))
  const signature = [...new Set([...names, ...codeNames, ...codes])].join('/')
  const lower = signature.toLowerCase()
  if (lower.includes('mongoparseerror') || lower.includes('mongoinvalidargumenterror')) return `MongoDB URI format is invalid (${signature}).`
  if (lower.includes('authenticationfailed') || lower.includes('autherror') || codes.includes('18')) return `MongoDB authentication failed; check the Atlas database user (${signature}).`
  if (lower.includes('serverselection') || lower.includes('networkerror') || ['ENOTFOUND', 'ETIMEDOUT', 'ECONNREFUSED'].some((code) => codes.includes(code))) return `MongoDB Atlas could not be reached; check Atlas network access and DNS (${signature}).`
  return `MongoDB connection or ping failed (${signature || 'unknown driver error'}).`
}

async function connectDatabase(uri = process.env.MONGODB_URI) {
  configured = Boolean(uri && String(uri).trim())
  if (!configured) {
    connectionError = null
    pingOk = false
    return databaseStatus()
  }
  try {
    const dbName = process.env.MONGODB_DB_NAME || undefined
    await mongoose.connect(String(uri).trim(), { dbName, serverSelectionTimeoutMS: 10000, maxPoolSize: 10 })
    const result = await mongoose.connection.db.command({ ping: 1 })
    pingOk = result.ok === 1
    if (!pingOk) throw new Error('MongoDB ping did not return ok.')
    connectionError = null
    return databaseStatus()
  } catch (error) {
    connectionError = safeErrorMessage(error)
    pingOk = false
    return databaseStatus()
  }
}

function databaseStatus() {
  const envConfigured = Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim())
  return {
    configured: configured || envConfigured,
    connected: mongoose.connection.readyState === 1 && pingOk,
    pingOk: mongoose.connection.readyState === 1 && pingOk,
    databaseName: mongoose.connection.readyState === 1 ? mongoose.connection.name : null,
    error: connectionError,
  }
}

module.exports = { connectDatabase, databaseStatus }
