// @moneywidget-release {"formatVersion":1,"product":"MoneyWidget","version":"0.1.0","launcherApi":{"min":1,"max":1}}
"use strict";

const manifest = Object.freeze({
  formatVersion: 1,
  product: "MoneyWidget",
  version: "0.1.0",
  launcherApi: Object.freeze({ min: 1, max: 1 }),
});

async function healthCheck(context) {
  return {
    ok: true,
    version: manifest.version,
    mode: context && context.mode ? context.mode : "unknown",
    writesPerformed: false,
  };
}

async function run(context) {
  if (config.runsInWidget) {
    const widget = new ListWidget();
    widget.addText("MoneyWidget");
    const status = widget.addText(`基礎設施測試版 ${manifest.version}`);
    status.font = Font.systemFont(12);
    status.textColor = Color.gray();
    widget.addSpacer();
    const note = widget.addText("尚未啟用記帳功能");
    note.font = Font.systemFont(11);
    Script.setWidget(widget);
    return;
  }

  const view = new Alert();
  view.title = "MoneyWidget";
  view.message = [
    `版本：${manifest.version}`,
    `Launcher API：${context.launcherApiVersion}`,
    "MW-09 安裝與更新基礎設施測試版。",
    "此版本不建立任何記帳資料。",
  ].join("\n");
  view.addAction("好");
  await view.presentAlert();
}

module.exports = { manifest, healthCheck, run };
