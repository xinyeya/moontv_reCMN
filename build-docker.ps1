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

Write-Host ""
Write-Host "打包完成：$PSScriptRoot\maoying.tar"
