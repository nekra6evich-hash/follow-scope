import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

const workflows=new URL('../.github/workflows/',import.meta.url)
test('publication workflows keep third-party actions pinned and avoid privileged PR events',()=>{
  const files=readdirSync(workflows).filter(name=>/\.ya?ml$/.test(name))
  assert.ok(files.length)
  for(const file of files){
    const yaml=readFileSync(new URL(file,workflows),'utf8')
    assert.doesNotMatch(yaml,/\b(?:pull_request_target|workflow_run)\s*:/,file)
    for(const line of yaml.split(/\r?\n/)){
      const action=line.match(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/)
      if(action)assert.match(action[1],/^[\w.-]+\/[\w./-]+@[a-f0-9]{40}$/,file)
    }
  }
})

test('publication keeps credentials out of builds and installs without lifecycle scripts',()=>{
  const yaml=readFileSync(new URL('static.yml',workflows),'utf8')
  assert.match(yaml,/^permissions: \{\}$/m)
  assert.match(yaml,/persist-credentials: false/)
  assert.match(yaml,/pnpm install --frozen-lockfile --ignore-scripts/)
  assert.match(yaml,/pnpm test/)
  assert.doesNotMatch(yaml,/\$\{\{\s*secrets\./)
  const build=yaml.split(/\n  deploy:/)[0]
  assert.doesNotMatch(build,/\b(?:pages|id-token|contents):\s*write/)
})
