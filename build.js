import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'

const {version} = JSON.parse(readFileSync('package.json','utf8'))
const {outputFiles} = await build({
  entryPoints:['editor.js'], bundle:true, minify:true, write:false,
  legalComments:'inline', define:{FOLIO_VERSION:JSON.stringify(version)}, target:['safari16.4','chrome110'],
})
const template = readFileSync('page.html','utf8')
writeFileSync('index.html', template
  .replace('/* styles */', () => readFileSync('editor.css','utf8'))
  .replace('/* app */', () => outputFiles[0].text))
