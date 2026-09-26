#!/bin/sh
# 使用正在运行的 moontv 的同一个镜像；不开端口、不重新构建、不挂载数据库。
set -eu
task_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
task_container=${MOONTV_CONTAINER:-moontv}
task_image=$(docker inspect --format '{{.Image}}' "$task_container")
task_running=$(docker inspect --format '{{.State.Running}}' "$task_container")
if [ "$task_running" != true ]; then
  echo 'MoonTV 容器未运行，请先启动原服务。' >&2
  exit 1
fi
if [ ! -f "$task_dir/source-manager.cjs" ]; then
  echo '请将 source-manager.cjs 与本启动脚本放在同一目录。' >&2
  exit 1
fi
# 只共享网络以访问现有后台；所有报告、备份存到宿主机脚本目录。
if [ -t 0 ] && [ -t 1 ]; then
  set -- -it "$@"
else
  set -- -i "$@"
fi
task_tty=$1
shift
exec docker run --rm "$task_tty" \
  --network "container:$task_container" \
  --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$task_dir,dst=/work" \
  --workdir /work --entrypoint node \
  "$task_image" /work/source-manager.cjs "$@"
