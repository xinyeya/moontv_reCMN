$ErrorActionPreference = "Stop"

# ==========================================
# MoonTV 一键部署
# ==========================================

$ProjectDir = "D:\xinye\AI\moontv"
$SourceDir  = "$ProjectDir\source"
$TarFile    = "$ProjectDir\moontv.tar"

$ImageName  = "moontv"
$ImageTag   = "latest"

# 服务器
$Server     = "root@123.57.21.41"
$ServerDir  = "/www/docker/moontv"

# SSH
$SSHKey     = "$env:USERPROFILE\.ssh\shiri-deploy-20261006-deae4f82"
$KnownHosts = "$env:USERPROFILE\.ssh\shiri-known-hosts"


Write-Host ""
Write-Host "=========================================="
Write-Host "          MoonTV 一键更新"
Write-Host "=========================================="
Write-Host ""


# ==========================================
# 检查 Docker
# ==========================================

Write-Host "[1/6] 检查 Docker..."

docker info *> $null

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Docker 没有运行，请先启动 Docker Desktop。"
    Read-Host "按回车退出"
    exit 1
}


# ==========================================
# 本地构建
# ==========================================

Write-Host ""
Write-Host "[2/6] 正在本地构建 MoonTV..."
Write-Host ""

Set-Location $ProjectDir

docker build -t "${ImageName}:${ImageTag}" .\source

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "构建失败！服务器不会进行任何修改。"
    Read-Host "按回车退出"
    exit 1
}


# ==========================================
# 导出镜像
# ==========================================

Write-Host ""
Write-Host "[3/6] 正在导出 Docker 镜像..."

if (Test-Path $TarFile) {
    Remove-Item $TarFile -Force
}

docker save -o $TarFile "${ImageName}:${ImageTag}"

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "镜像导出失败！"
    Read-Host "按回车退出"
    exit 1
}

$SizeMB = [math]::Round((Get-Item $TarFile).Length / 1MB, 2)

Write-Host "镜像导出完成：$SizeMB MB"


# ==========================================
# 上传服务器
# ==========================================

Write-Host ""
Write-Host "[4/6] 正在上传服务器..."
Write-Host ""

scp `
    -i $SSHKey `
    -o "IdentitiesOnly=yes" `
    -o "BatchMode=yes" `
    -o "UserKnownHostsFile=$KnownHosts" `
    -o "StrictHostKeyChecking=yes" `
    $TarFile `
    "${Server}:${ServerDir}/moontv.tar"

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "上传失败！"
    Read-Host "按回车退出"
    exit 1
}


# ==========================================
# 服务器更新
# ==========================================

Write-Host ""
Write-Host "[5/6] 正在导入新镜像..."
Write-Host "[6/6] 正在重新启动 MoonTV..."
Write-Host ""

$RemoteCommand = @"
cd $ServerDir && \
BACKUP_TAG=`"backup-`$(date +%Y%m%d-%H%M%S)`" && \
echo `"备份当前镜像：moontv:`$BACKUP_TAG`" && \
docker tag moontv:latest moontv:`$BACKUP_TAG && \
echo `"导入新镜像...`" && \
docker load -i moontv.tar && \
echo `"重新创建 MoonTV 容器...`" && \
docker compose up -d --no-build --force-recreate moontv && \
echo `"等待容器启动...`" && \
sleep 3 && \
echo `"当前容器状态：`" && \
docker ps --filter name=moontv && \
echo `"最近日志：`" && \
docker logs --tail 20 moontv
"@

ssh `
    -i $SSHKey `
    -o "IdentitiesOnly=yes" `
    -o "BatchMode=yes" `
    -o "UserKnownHostsFile=$KnownHosts" `
    -o "StrictHostKeyChecking=yes" `
    $Server `
    $RemoteCommand

if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "服务器更新过程中出现错误！"
    Write-Host "旧镜像已经保留，可以用于回退。"
    Read-Host "按回车退出"
    exit 1
}


Write-Host ""
Write-Host "=========================================="
Write-Host "          MoonTV 更新完成！"
Write-Host "=========================================="
Write-Host ""

Read-Host "按回车关闭"