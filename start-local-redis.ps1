$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceRoot = Join-Path $projectRoot 'source'
$envPath = Join-Path $projectRoot '.env'

if (-not (Test-Path -LiteralPath $envPath)) {
    throw "未找到配置文件：$envPath"
}

$settings = @{}
Get-Content -LiteralPath $envPath | ForEach-Object {
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
        $settings[$matches[1]] = $matches[2].Trim('"', "'")
    }
}

if (-not $settings['MOONTV_PASSWORD']) {
    throw '请先在 .env 中设置 MOONTV_PASSWORD。'
}

$redisCli = 'C:\Program Files\Memurai\memurai-cli.exe'
if (-not (Test-Path -LiteralPath $redisCli)) {
    throw '未找到 Memurai。请先安装 Redis 兼容服务。'
}

$ping = & $redisCli ping
if ($LASTEXITCODE -ne 0 -or $ping -ne 'PONG') {
    throw 'Redis 服务未运行。请检查 Windows 服务 Memurai。'
}

$env:USERNAME = 'admin'
$env:PASSWORD = $settings['MOONTV_PASSWORD']
$env:SITE_NAME = $settings['SITE_NAME']
$env:NEXT_PUBLIC_STORAGE_TYPE = 'redis'
$env:REDIS_URL = 'redis://127.0.0.1:6379'
$env:NEXT_PUBLIC_ENABLE_REGISTER = 'true'
$env:NEXT_PUBLIC_REQUIRE_LOGIN = 'false'
# 观影室需要 Socket.IO 长连接，必须走自定义服务器（dev-server.cjs），
# 普通的 next dev 不会启动 Socket.IO。
$env:HOSTNAME = '127.0.0.1'
$env:PORT = '3200'

Set-Location -LiteralPath $sourceRoot
if (-not (Test-Path -LiteralPath 'node_modules\next\dist\bin\next')) {
    corepack pnpm install --frozen-lockfile --ignore-scripts
    if ($LASTEXITCODE -ne 0) { throw '依赖安装失败。' }
}

node scripts/convert-config.js
if ($LASTEXITCODE -ne 0) { throw '运行时配置生成失败。' }
node scripts/generate-manifest.js
if ($LASTEXITCODE -ne 0) { throw '站点清单生成失败。' }

Write-Host '猫影本地预览：http://127.0.0.1:3200' -ForegroundColor Green
Write-Host '按 Ctrl+C 停止网页服务。'
node dev-server.cjs
