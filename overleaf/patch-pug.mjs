import fs from 'node:fs'

const targets = [
  '/overleaf/services/web/app/views/project/ide-react.pug',
  '/overleaf/services/web/app/views/project/ide-react-detached.pug',
]

const marker = '/* overleaf-annotator-injected */'
const snippet = `
//- ${marker}
block append css
\tlink(rel='stylesheet' href='/_annotator/static/overlay.css')

block append foot-scripts
\tscript(
\t\ttype='text/javascript'
\t\tnonce=scriptNonce
\t\tsrc='/_annotator/static/overlay.js'
\t\tdefer=true
\t)
`

for (const filePath of targets) {
  if (!fs.existsSync(filePath)) {
    console.log(`[patch-pug] skipping missing file: ${filePath}`)
    continue
  }
  const content = fs.readFileSync(filePath, 'utf8')
  if (content.includes(marker)) {
    console.log(`[patch-pug] already patched: ${filePath}`)
    continue
  }
  fs.writeFileSync(filePath, content.trimEnd() + '\n' + snippet, 'utf8')
  console.log(`[patch-pug] patched: ${filePath}`)
}
