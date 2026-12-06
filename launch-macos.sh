#!/bin/bash
set -u

resources=$(cd "$(/usr/bin/dirname "$0")" && /bin/pwd -P) || exit 1
user_id=$(/usr/bin/id -u)
domain="gui/$user_id"
label="local.kamalifoss.course-rd-workbench"
job="$domain/$label"
plist="$resources/$label.plist"
log_dir="$HOME/Library/Logs/课程研发工作台"
[[ -r $resources/port ]] || { printf '%s\n' '请先安装「课程研发工作台.app」。' >&2; exit 1; }
port=$(< "$resources/port")
base_url="http://127.0.0.1:$port"
mode=${1:-start}
action="启动"
[[ $mode == stop ]] && action="停止"

record() {
    printf '[%s] %s\n' "$(/bin/date '+%F %T')" "$1" >&3
}

fail() {
    local message="$1"
    record "$action失败。$message"
    printf '%s\n' "$message" >&2
    exit 1
}

if ! /bin/mkdir -p "$log_dir" || ! { exec 3>>"$log_dir/launcher.log"; }; then
    exec 3>/dev/null
    fail "无法写入日志目录 $log_dir，请检查目录是否可写。"
fi

request() {
    /usr/bin/curl -q --noproxy '*' -fsS --max-time 1 "$base_url$1" 2>/dev/null
}

ready() {
    [[ $(request /healthz) == '{"service":"course-rd-workbench","status":"ok"}' ]]
}

port_in_use() {
    /usr/bin/nc -z -G 1 127.0.0.1 "$port" >/dev/null 2>&1
}

job_loaded() {
    /bin/launchctl print "$job" >/dev/null 2>&1
}

start() {
    if ready; then
        record '已有工作台服务通过健康检查，复用当前服务。'
    else
        if port_in_use; then
            ready || fail "本机 $port 端口已被占用，请检查当前运行的服务。"
        elif job_loaded; then
            /bin/launchctl kickstart "$job" 1>&3 2>&3 || fail "后台服务无法启动，详情见 $log_dir/launcher.log。"
        else
            [[ -r $plist ]] || fail '找不到后台服务配置，请重新安装「课程研发工作台.app」。'
            /bin/launchctl bootstrap "$domain" "$plist" 1>&3 2>&3 || job_loaded || \
                fail "无法注册后台服务，详情见 $log_dir/launcher.log。"
        fi

        local deadline=$((SECONDS + 8))
        until ready; do
            if (( SECONDS >= deadline )); then
                fail "后台服务未能通过健康检查，详情见 $log_dir/server.log。"
            fi
            /bin/sleep 0.25
        done
        record '后台服务已通过健康检查。'
    fi

    if [[ ${NO_OPEN:-0} != 1 ]]; then
        /usr/bin/open "$base_url" 1>&3 2>&3 || fail "服务已就绪，但系统未能打开默认浏览器。请访问 $base_url。"
        record "已请系统用默认浏览器打开 $base_url。"
    fi
}

stop() {
    if job_loaded; then
        /bin/launchctl bootout "$job" 1>&3 2>&3 || ! job_loaded || \
            fail "无法停止后台服务，详情见 $log_dir/launcher.log。"
    fi

    record '工作台服务已停止。'
}

case $mode in
    start) start ;;
    stop) stop ;;
    *) exit 2 ;;
esac
