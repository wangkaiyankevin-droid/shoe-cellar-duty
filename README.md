# 鞋窖值班室

你在鞋窖组织替 Claude 守夜班。主管盯着你放进来的人，隔壁「大肥鱼」盼着你多赶走几个。窗口外排着八位访客，开门的按钮在你手边。

**[下载游戏（ZIP）](https://codeload.github.com/wangkaiyankevin-droid/shoe-cellar-duty/zip/refs/heads/main)**　解压，用浏览器打开 `outputs/鞋窖值班室.html`，点「开始值班」。离线也能玩。

![雨夜的 Claude 门禁席，窗口中央亮着「开始值班」](docs/images/title.png)

## 她的 IP 为什么一直在换？

阿米娜把两张工牌递到窗口，说自己刚从新加坡飞到悉尼。点开「登录 IP」追问，她告诉你，自己过闸四分钟后才登录。右边的签到记录对得上吗？

![阿米娜回答关于 IP 的追问，审查终端同时列出她的登录与签到时间](docs/images/investigation.png)

你还可以近看访客、翻履历、查他问过 Claude 什么。拿定主意就按 **1 放行**、**2 赶走**，也可以直接点按钮。

## 交班

第八位访客离开，值班簿开始逐笔复核。两套班表都有三种结局。想知道哪一笔决定改变了结果，结算后点「查看值班簿」。

![交班时，八笔门禁记录依次亮起，显示判对、漏放或误赶](docs/images/shift-review.png)

## 构建

在仓库根目录运行以下命令，生成的游戏位于 `outputs/鞋窖值班室.html`。

```sh
python3 work/shoe-cellar-demo/build.py
```
