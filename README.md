# mythos

## 克隆仓库

```bash
git clone https://github.com/yanjewel/mythos.git
cd mythos
```

## 同步主分支

在仓库目录中运行以下命令，获取 `main` 分支的最新提交。

```bash
git switch main
git pull --ff-only
```

如果本地和远程分支各有新提交，`--ff-only` 会停止更新，保留本地提交。
