#!/usr/bin/env node
/** Run the local OneBot v11 mock server and print the console URL. */

import { createMockOneBotServer } from './mock-onebot-server.mjs'

function printUsage() {
  console.log([
    '用法: node scripts/mock-onebot.mjs [选项]',
    '',
    '选项:',
    '  -p, --port <端口>    监听端口，默认 3001；传 0 由系统选择空闲端口',
    '      --host <地址>    绑定地址，默认 127.0.0.1',
    '      --token <值>     要求 OneBot 客户端使用 Authorization: Bearer <值>',
    '  -h, --help           显示帮助',
    '',
    '启动后打开控制台页面即可手动发送模拟群聊/私聊消息。',
  ].join('\n'))
}

function parseArguments(argv) {
  const options = { port: 3001, host: '127.0.0.1', token: undefined }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const equalsIndex = argument.indexOf('=')
    const name = equalsIndex >= 0 ? argument.slice(0, equalsIndex) : argument
    const inlineValue = equalsIndex >= 0 ? argument.slice(equalsIndex + 1) : undefined
    const takeValue = () => {
      if (inlineValue !== undefined) return inlineValue
      const next = argv[index + 1]
      if (next === undefined || next.startsWith('-')) {
        throw new Error(`${name} 缺少值。`)
      }
      index += 1
      return next
    }
    if (name === '--help' || name === '-h') {
      options.help = true
    } else if (name === '--port' || name === '-p') {
      const raw = takeValue()
      if (!/^\d+$/u.test(raw)) throw new Error(`端口必须是整数：${raw}`)
      const port = Number(raw)
      if (!Number.isSafeInteger(port) || port > 65_535) throw new Error(`端口超出范围：${raw}`)
      options.port = port
    } else if (name === '--host') {
      const raw = takeValue()
      if (raw.length === 0) throw new Error('--host 不能为空。')
      options.host = raw
    } else if (name === '--token') {
      const raw = takeValue()
      options.token = raw.length > 0 ? raw : undefined
    } else {
      throw new Error(`未知参数：${argument}`)
    }
  }
  return options
}

let options
try {
  options = parseArguments(process.argv.slice(2))
} catch (error) {
  console.error(`参数错误：${error instanceof Error ? error.message : String(error)}`)
  console.error('运行 node scripts/mock-onebot.mjs --help 查看用法。')
  process.exit(1)
}
if (options.help) {
  printUsage()
  process.exit(0)
}

const mock = createMockOneBotServer({ host: options.host, port: options.port, token: options.token })
try {
  const address = await mock.listen()
  const localOnly = address.host === '127.0.0.1' || address.host === 'localhost' || address.host === '::1'
  const displayHost = address.host === '0.0.0.0' || address.host === '::' ? '127.0.0.1' : address.host
  const urlHost = displayHost.includes(':') ? `[${displayHost}]` : displayHost
  console.log('')
  console.log('OneBot 模拟服务器已启动')
  console.log(`  控制台:    http://${urlHost}:${address.port}/`)
  console.log(`  WebSocket: ${mock.wsUrl}`)
  console.log(`  Token 鉴权: ${options.token === undefined ? '未启用' : '已启用（Authorization: Bearer）'}`)
  if (!localOnly) {
    console.warn('  注意: 当前绑定到非回环地址，控制台和模拟接口没有登录鉴权，请仅在可信网络使用。')
  }
  console.log('  按 Ctrl+C 停止服务器。')
  console.log('')
} catch (error) {
  if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'EADDRINUSE') {
    console.error(`端口 ${options.port} 已被占用，请先停止占用该端口的程序，或使用 --port 指定其他端口。`)
  } else {
    console.error('OneBot 模拟服务器启动失败：', error instanceof Error ? error.message : error)
  }
  await mock.close().catch(() => {})
  process.exit(1)
}

let stopping = false
const shutdown = async () => {
  if (stopping) return
  stopping = true
  await mock.close().catch(() => {})
  process.exit(0)
}
process.on('SIGINT', () => { void shutdown() })
process.on('SIGTERM', () => { void shutdown() })
