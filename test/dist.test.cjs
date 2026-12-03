"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Core = require("../src/launcher/core.js");

const root = path.join(__dirname, "..");

test("committed dist contains one self-contained Launcher and one complete program", () => {
  const launcher = fs.readFileSync(path.join(root, "dist", "MoneyWidget Launcher.js"), "utf8");
  const main = fs.readFileSync(path.join(root, "dist", "MoneyWidget.js"), "utf8");
  assert.match(launcher, /MoneyWidget fixed Launcher/);
  assert.doesNotMatch(launcher, /importModule\("core"\)/);
  assert.match(launcher, /owner: "s10459020"/);
  assert.equal(main, fs.readFileSync(path.join(root, "src", "main", "MoneyWidget.js"), "utf8"));
  assert.equal(Core.parseReleaseManifest(main).version, "0.1.0");
  assert.doesNotMatch(main, /config\.json|transactions\.json/);
});
