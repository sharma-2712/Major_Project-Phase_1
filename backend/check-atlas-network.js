const dns = require('node:dns').promises
const net = require('node:net')
const path = require('node:path')
require('dotenv').config({ path: path.resolve(__dirname, '.env'), quiet: true })

async function main() {
  const uri = process.env.MONGODB_URI
  if (!uri) {
    console.log('Atlas URI loaded: false')
    process.exitCode = 1
    return
  }
  const host = new URL(uri).hostname
  try {
    const targets = await dns.resolveSrv(`_mongodb._tcp.${host}`)
    const reachable = await Promise.all(targets.map((target) => new Promise((resolve) => {
      const socket = net.createConnection({ host: target.name, port: target.port })
      const finish = (result) => { socket.destroy(); resolve(result) }
      socket.setTimeout(2500, () => finish(false))
      socket.once('connect', () => finish(true))
      socket.once('error', () => finish(false))
    })))
    console.log(JSON.stringify({ atlasSrvDnsResolved: true, srvTargetCount: targets.length, reachableTcpTargets: reachable.filter(Boolean).length }))
  } catch (error) {
    const code = /^[A-Za-z0-9_-]{1,32}$/.test(String(error.code || '')) ? error.code : 'unclassified'
    console.log(JSON.stringify({ atlasSrvDnsResolved: false, safeErrorCode: code }))
    process.exitCode = 1
  }
}

main().catch((error) => {
  const name = /^[A-Za-z0-9]{1,50}$/.test(String(error.name || '')) ? error.name : 'Error'
  console.log(JSON.stringify({ atlasSrvDnsResolved: false, safeErrorType: name }))
  process.exitCode = 1
})
