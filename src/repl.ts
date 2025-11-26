import repl from 'node:repl'

import { $, activate_hardline, deactivate_hardline, init } from '#root/api.ts'

await init({ cache: false })

const server = repl.start({
  prompt: '>> ',
  terminal: true,
  preview: false,
})

server.defineCommand('hl', async () => {
  server.clearBufferedCommand()
  server.output.write('-activating hardline-\n')
  await activate_hardline()
  server.setPrompt('!> ')
  server.displayPrompt()
})

server.defineCommand('dc', async () => {
  server.clearBufferedCommand()
  await deactivate_hardline()
  server.output.write('-hardline disconnected-\n')
  server.setPrompt('>> ')
  server.displayPrompt()
})

server.context.$ = $
