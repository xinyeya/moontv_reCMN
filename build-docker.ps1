docker build -t moontv:latest .\source

if ($LASTEXITCODE -ne 0) {
    Write-Host "Docker 构建失败"
    exit 1
}

Remove-Item .\moontv.tar -ErrorAction SilentlyContinue

docker save -o .\moontv.tar moontv:latest

Write-Host ""
Write-Host "打包完成：D:\xinye\AI\moontv\moontv.tar"