param([string]$TvProject = 'D:\xinye\AI\Docker\MaoyingTV')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$gradleFile = Join-Path $TvProject 'app\build.gradle.kts'
$version = [regex]::Match([IO.File]::ReadAllText($gradleFile), 'versionName\s*=\s*"([^"]+)"').Groups[1].Value
if (-not $version) { throw '未找到 TV 版本号' }
$apk = Join-Path $TvProject "release\云视听猫影-TV-v$version-release.apk"
if (-not (Test-Path -LiteralPath $apk)) { throw '请先在 MaoyingTV 项目运行 build-release.bat' }
$target = Join-Path $projectRoot 'source\public\app\tv'
New-Item -ItemType Directory -Force -Path $target | Out-Null
# Only the installable package is copied; never publish the signing directory.
Copy-Item -LiteralPath $apk -Destination (Join-Path $target 'maoying-tv.apk') -Force
Copy-Item -LiteralPath $apk -Destination (Join-Path $target 'maoying-tv') -Force
$stream = [IO.File]::OpenRead($apk)
$algorithm = [Security.Cryptography.SHA256]::Create()
try { $hash = [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
finally { $stream.Dispose(); $algorithm.Dispose() }
$metadata = [ordered]@{
    version = $version
    sizeMB = [Math]::Round((Get-Item -LiteralPath $apk).Length / 1MB, 2).ToString('0.00', [Globalization.CultureInfo]::InvariantCulture)
    minAndroid = '5.0'
    sha256 = $hash
}
[IO.File]::WriteAllText((Join-Path $target 'release.json'), ($metadata | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $target 'SHA256.txt'), "$hash  maoying-tv.apk`n", [Text.UTF8Encoding]::new($false))
Write-Host "TV 下载文件已准备：$target（版本 $version）"
