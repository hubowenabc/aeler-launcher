const path = require('path')
const fs = require('fs')

// 读取单个版本 json 原始内容
function readVersionJson(base, versionId) {
  const jsonFile = path.join(base, 'versions', versionId, versionId + '.json')
  if (!fs.existsSync(jsonFile)) return null
  try {
    return JSON.parse(fs.readFileSync(jsonFile, 'utf8'))
  } catch {
    return null
  }
}

// 沿 inheritsFrom 链合并版本元数据
function resolveVersionChain(base, versionId) {
  const chain = []
  const merged = {
    libraries: [],
    arguments: { game: [], jvm: [] },
    downloads: {},
    assetIndex: null
  }
  let current = versionId
  let depth = 0

  while (current && depth < 10) {
    const meta = readVersionJson(base, current)
    if (!meta) break
    chain.push(current)

    if (meta.mainClass) merged.mainClass = meta.mainClass
    if (meta.assets) merged.assets = meta.assets
    if (meta.jar) merged.jar = meta.jar
    if (meta.id) merged.id = meta.id

    if (Array.isArray(meta.libraries)) merged.libraries.push(...meta.libraries)
    if (meta.assetIndex) merged.assetIndex = meta.assetIndex
    if (meta.arguments) {
      if (Array.isArray(meta.arguments.game)) merged.arguments.game.push(...meta.arguments.game)
      if (Array.isArray(meta.arguments.jvm)) merged.arguments.jvm.push(...meta.arguments.jvm)
    }
    if (meta.downloads) merged.downloads = Object.assign({}, meta.downloads, meta.downloads)

    current = meta.inheritsFrom
    depth++
  }

  // 依赖库按名称去重，后者覆盖前者
  const libMap = new Map()
  for (const lib of merged.libraries) {
    if (lib && lib.name) libMap.set(lib.name, lib)
  }
  merged.libraries = [...libMap.values()]
  merged.chain = chain
  return merged
}

// 把 maven 坐标（group:artifact:version[:classifier]）转成本地仓库相对路径
function mavenToPath(name) {
  const parts = name.split(':')
  const [group, artifact, version] = parts
  const classifier = parts[3]
  const groupPath = group.replace(/\./g, '/')
  const file = classifier
    ? `${artifact}-${version}-${classifier}.jar`
    : `${artifact}-${version}.jar`
  return path.join(groupPath, artifact, version, file)
}

module.exports = {
  readVersionJson,
  resolveVersionChain,
  mavenToPath
}
