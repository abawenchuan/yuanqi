# 源起 V1.0 — 备份说明（2026-10-18）

## 本次包含
- app/src/main：完整前端源码（assets/*.js、style.css、index.html）+ Java + res
- yuanqi-release.jks：正式签名（RSA 4096，口令 YuanQi2026!Key，别名 yuanqi）
- 源起-V1.0.apk：正式签名安装包（签名 MD5 3a03bcf313ecd7ca81f02e268dac9cc0）
- 网页版-源起.html：单文件网页版
- 备案材料-源起/：APP 备案填报清单 + 图标（192/512/1024）
- 软著材料/：源程序 60 页 PDF、说明书 17 页 PDF、材料清单、界面截图、产品官网
- build_apk.sh / PubKey.java：可复用构建与公钥导出脚本

## 本次变更（相对上一版）
1. 新增 APP 内「ⓘ 关于」入口：显示主办单位、包名、APP 备案号、公安备案号、客服邮箱，
   并可一键用系统浏览器打开隐私政策 / 用户协议 / 权限清单 / 官网（原生新增 Android.openUrl 桥接）。
2. 分子详情页增加「晶体排列」功能提示。
3. 网页版桌面适配：宽屏下按 460px 手机画幅居中，不再横向拉伸。
4. APK 改为正式签名（RSA 4096），不再是 debug 签名。
5. 合规网页上线：http://47.108.220.19/yuanqi/{privacy,agreement,permissions}.html

## 回滚方法
整目录覆盖回工作区即可；重新打包：bash build-cli/build_apk.sh（需在项目根、用 JDK17）

## 遗留待办
- 真实 ICP / APP / 公安备案号拿到后：改 main.js 的 YQ_ABOUT 常量 + product-site 四个网页页脚，
  然后 python build-cli/deploy_site.py 重新上传
- 备案用真机截图需重截（2400x1080，5 张）
