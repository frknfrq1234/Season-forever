// Builds the website and zips it for drag-and-drop hosting (for example https://app.netlify.com/drop).
import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = `${root}season-forever-site.zip`

execFileSync(process.execPath, [`${root}node_modules/vite/bin/vite.js`, 'build'], { cwd: root, stdio: 'inherit' })

async function files(dir, prefix = '') {
  const found = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = prefix + entry.name
    if (entry.isDirectory()) found.push(...(await files(`${dir}/${entry.name}`, `${name}/`)))
    else found.push(name)
  }
  return found.sort()
}

// Minimal ZIP writer (no extra dependency), with UTF-8 names.
const local = []
const central = []
let offset = 0
for (const name of await files(`${root}dist`)) {
  const data = await readFile(`${root}dist/${name}`)
  const packed = deflateRawSync(data, { level: 9 })
  const useDeflate = packed.length < data.length
  const body = useDeflate ? packed : data
  const fileName = Buffer.from(name)
  const header = Buffer.alloc(30)
  header.writeUInt32LE(0x04034b50, 0)
  header.writeUInt16LE(20, 4)
  header.writeUInt16LE(0x0800, 6)
  header.writeUInt16LE(useDeflate ? 8 : 0, 8)
  header.writeUInt32LE(0x00210000, 10) // fixed date (1980-01-01) for reproducible archives
  header.writeUInt32LE(crc32(data), 14)
  header.writeUInt32LE(body.length, 18)
  header.writeUInt32LE(data.length, 22)
  header.writeUInt16LE(fileName.length, 26)
  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt16LE(20, 4)
  header.copy(entry, 6, 4, 30)
  entry.writeUInt32LE(offset, 42)
  local.push(header, fileName, body)
  central.push(entry, fileName)
  offset += header.length + fileName.length + body.length
}
const directory = Buffer.concat(central)
const end = Buffer.alloc(22)
end.writeUInt32LE(0x06054b50, 0)
end.writeUInt16LE(central.length / 2, 8)
end.writeUInt16LE(central.length / 2, 10)
end.writeUInt32LE(directory.length, 12)
end.writeUInt32LE(offset, 16)
await writeFile(out, Buffer.concat([...local, directory, end]))
console.log(`\nWrote ${out} (${((offset + directory.length) / 1e6).toFixed(1)} MB). Drag it onto https://app.netlify.com/drop to publish.`)
