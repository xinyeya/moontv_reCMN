Set-Location $PSScriptRoot
docker compose build moontv

if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker 构建失败"
    exit 1
}

docker save -o .\maoying.tar maoying:latest

if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker 镜像导出失败"
    exit 1
}

$archiveHash = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'maoying.tar') -Algorithm SHA256).Hash.ToLowerInvariant()
# Linux sha256sum requires LF; PowerShell Set-Content writes CRLF on Windows.
[System.IO.File]::WriteAllText(
    (Join-Path $PSScriptRoot 'maoying.tar.sha256'),
    "$archiveHash  maoying.tar`n",
    [System.Text.Encoding]::ASCII
)

Write-Host ""
Write-Host "打包完成：$PSScriptRoot\maoying.tar"
