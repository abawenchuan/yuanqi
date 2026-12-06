<script>
export default {
  onLaunch() {
    // #ifdef APP-PLUS
    // 全程竖屏（manifest 静态配置 + 运行时再锁一次，兜住 iPad 分屏/台前调度）
    try { plus.screen.lockOrientation('portrait-primary'); } catch (e) {}
    // #endif
  },
  onShow() {
    // #ifdef APP-PLUS
    try { plus.screen.lockOrientation('portrait-primary'); } catch (e) {}
    // #endif
  },
  onHide() {}
}
</script>

<style>
/* 与 H5 深色底一致，避免启动瞬间白闪 */
page {
  background-color: #000000;
}
</style>
