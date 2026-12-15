# 会话删除

在侧边栏会话菜单中、**归档会话**旁边增加 **删除会话**。确认后会真正删除该会话，而不是把它隐藏。

## 安装

这个包还没有发布到 npm，先直接从仓库安装：

```sh
dsh plugin --profile web add github:simbaHJF/dsh-session-delete
```

等 `@simbaHJF/dsh-session-delete` 发布到 npm 后，`dsh plugin --profile web add @simbaHJF/dsh-session-delete` 也可以。如果当前进程没有自动重载，请重启 DSH，或在插件页把插件关闭再开启。需要 DSH `^0.2.3-alpha.3 || ^0.3.0-rc.2`，且 Web profile 使用 JSONL 会话存储后端。

这个包是纯 ESM、没有构建步骤，所以 Git 安装不需要额外批准构建脚本。要固定到某个提交，用 `github:simbaHJF/dsh-session-delete#<完整 sha>`。也可以本地打包：`npm pack` 后执行 `dsh plugin --profile web add ./simbaHJF-dsh-session-delete-0.1.1.tgz`。

## 删除范围

- 会话在会话存储根目录下的日志目录，包括所有已存储的格式代次和写入锁文件。
- 会话的投影缓存记录（当部署使用 `storages/session_projcache/sessions/<id>.json` 布局时）。
- 会话的工作区归属、归档集合和置顶集合，使侧边栏立即移除该行。

已连接的页面通过现有的 `api-session/removed` 通知立即移除该行。

## 限制

- 仍在此 Host 中打开的会话（仍有活动 Agent）不能删除：Host 的追加路径会重新创建一个缺少头部的新日志。请重启 DSH 后再删除。插件绝不会在写入句柄仍打开时删除数据。
- 仍有后台任务在运行（作业、子代理后代、活动定时任务）的会话会被拒绝删除，避免在写入方仍在运行时移除数据。
- 仅支持 JSONL 会话存储后端；其他后端存储的会话会被拒绝，而不会猜测其文件位置。
- 附件按内容寻址，可能与其他会话共享，因此会保留。
- 其他插件自己的缓存不会被检查；本插件只清理随发行版提供的投影缓存和自身相关记录。
- 会话创建的 Git 工作树不会被回收，因为工作树清理只通过归档后续钩子触发。
- 旧版单文件 `storages/session_projcache.json` 记录不会重写。
- 会话搜索索引在下次观察时自行核对并移除已删除的来源，不会当场改写。
- 插件无法检测其他 DSH 进程是否正在使用同一会话，请只删除没有在其他 DSH 进程中打开的会话。

## 运行要求

- Web 配置需要随发行版提供的 `connection`、`sessionPersistence`、`workspaceRegistry` 和 JSONL 会话存储。缺少可选服务时只在返回结果中记录警告，不会直接抛错。
