import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { openSession, type Session, shutdown } from "./browser";
import { LONG_MAIL, PHONE, rect, rowPoint, SENDER } from "./phone";
import { message, StubApp } from "./stub-app";

// The app on a phone (iPhone 16 Pro: 402 x 874 CSS px) with a coarse pointer, through the built
// app in Chromium: touch targets (REQUIREMENTS.md, "Touch target, coarse pointer"), long values
// on narrow rows, the compact reader and list actions, the drawer, and the browser bar colour.

const LONG = "very.long.local.part.for.testing@subdomain.extremely-long-domain-name-example.org";
// A newsletter laid out for 640 px: a fixed table, a 600 px picture, two fixed columns and a
// preformatted line, the shapes that ran off a phone's frame.
const NEWSLETTER = [
  "From: News <news@example.org>",
  "To: shop@example.com",
  "Subject: Wide newsletter",
  "Message-ID: <wide@example.org>",
  "Content-Type: text/html; charset=utf-8",
  "",
  '<table width="640" style="width:640px" cellpadding="12"><tr><td>',
  '<p id="wide">Weekly digest</p>',
  '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAABCAYAAAAb4BS0AAAAD0lEQVR4AWI6du3pfxgGAAAA///xpfozAAAABklEQVQDAENQCoPdIYgdAAAAAElFTkSuQmCC" width="600" height="200" style="width:600px;height:200px">',
  '<table width="100%"><tr><td width="300" style="width:300px">Left</td><td width="300" style="width:300px">Right</td></tr></table>',
  `<pre>${"x".repeat(120)}</pre>`,
  "</td></tr></table>",
  "",
].join("\r\n");

// Fixed-width corporate HTML email combining sender <style> overrides, a blocked image column,
// fixed <colgroup>, `nowrap` cell, a fixed-width inline-block button in a table cell, and a wide
// margined block that clipped on phone screens.
const CORPORATE_MAIL = [
  "From: Delivery Notice <delivery@example.jp>",
  "To: shop@example.com",
  "Subject: Delivery notice",
  "Message-ID: <corporate@example.jp>",
  "Content-Type: text/html; charset=utf-8",
  "",
  "<style>",
  "  body { width: 640px !important; min-width: 640px !important; margin: 0; background: #eee; }",
  "  table.outer { width: 640px !important; background: #eee; }",
  "  table.card { width: 600px !important; background: #fff; }",
  "  td.icon { width: 160px !important; }",
  "  td.info { width: 440px !important; }",
  "  table:not([style]) td { background: rgb(0, 0, 255); }",
  '  table[style*="width: 120px"] td { background: rgb(0, 128, 0); }',
  "  #css-compact { width: 600px; }",
  "  @container card (max-width: 450px) { #css-compact { width: 120px; } }",
  "  .desktop-only { display: none; }",
  '  .gen::after { content: ".card{width:120px;}"; }',
  "  pre { white-space: pre; }",
  "</style>",
  '<table class="outer" width="640" cellpadding="12"><tr><td>',
  '  <table class="card" width="600" cellpadding="12"><tr>',
  '    <td class="icon" width="160"><img src="https://tracker.invalid/icon.png" width="140" height="140" style="width:140px;height:140px" alt=""></td>',
  '    <td class="info" width="440"><p id="delivery">お届け予定：13日(木) 時間帯希望なし ※荷量の増加や天候不良などにより、お届け予定日より遅延する場合があります。</p></td>',
  "  </tr></table>",
  '  <table width="600" style="width:600px"><colgroup><col width="200"><col width="400"></colgroup><tr><td></td><td nowrap>詳細は配達状況一覧をご確認ください。</td></tr></table>',
  '  <table id="compact" align="left" width="120" style="width: 120px"><tr><td id="compact-cell">Badge</td></tr></table><span id="beside">Label</span>',
  '  <table id="attr-only" width="120"><tr><td id="attr-only-cell">Attr</td></tr></table>',
  '  <table id="hidden-table" class="desktop-only" width="600"><tr><td>Hidden</td></tr></table>',
  '  <div id="gen" class="gen"></div>',
  '  <table id="shipping" width="600" style="width:600px"><thead><tr><th>Item</th><th id="ship-h2">Cost</th></tr></thead><tbody><tr><td>Express shipping to destination</td><td id="ship-c2">$12.00</td></tr></tbody><tfoot><tr><td>Total</td><td id="ship-f2">$12.00</td></tr></tfoot></table>',
  '  <table id="invoice" width="100%"><thead><tr><th>Item</th><th id="inv-h2" align="right">Cost</th></tr></thead><tbody><tr><td>Widget</td><td id="inv-c2" align="right">$12</td></tr></tbody><tfoot><tr><td>Total</td><td id="inv-f2" align="right">$12</td></tr></tfoot></table>',
  '  <table id="captioned" width="100%" style="caption-side:bottom"><caption id="cap">Invoice footer caption text</caption><tbody><tr><td>Subtotal</td><td id="cap-c2" align="right">$12</td></tr></tbody></table>',
  '  <table align="center"><tr><td width="560" align="center"><div><a id="button" href="https://example.jp/parcel" style="display:inline-block;line-height:60px;text-align:center;width:560px">配達状況を確認する</a></div></td></tr></table>',
  `<div style="clear:both;width:100%;margin:0 24px"><p>ご注意</p><pre id="code">${"x".repeat(60)}</pre></div>`,
  "</td></tr></table>",
  '<div id="css-compact-wrapper" style="container:card/inline-size"><table id="css-compact"><tr><td>Conditional badge</td></tr></table></div>',
  '<div style="width:400px">',
  '  <table id="nested-attr" width="600"><tr><td>Attr 600</td></tr></table>',
  '  <table id="nested-inline" style="width:600px"><tr><td>Inline 600</td></tr></table>',
  "</div>",
  "",
].join("\r\n");

const ADDRESSES = [
  { id: 1, address: "shop@example.com", note: "Main", enabled: true },
  { id: 2, address: LONG, note: "", enabled: false },
].map((a) => ({
  localPart: a.address.split("@")[0],
  domain: a.address.split("@")[1],
  displayName: "",
  forwardOnly: false,
  targetIds: [],
  lastReceivedAt: null,
  createdAt: 0,
  ...a,
}));

let app: StubApp;
let s: Session;

beforeAll(async () => {
  app = new StubApp();
  app.store.set(
    "long",
    message("long", LONG_MAIL, "Long sender", Date.now() + 1000, {
      from: `Newsletter <${SENDER}>`,
    }),
  );
  app.store.set("wide", message("wide", NEWSLETTER, "Wide newsletter", Date.now() + 2000));
  app.store.set(
    "corporate",
    message("corporate", CORPORATE_MAIL, "Delivery notice", Date.now() + 3000),
  );
  s = await openSession(app.origin, "/", { touch: PHONE });
  // Settings > Addresses with a long address; the stand-in knows only shop@example.com.
  const settings: Record<string, unknown> = {
    addresses: { addresses: ADDRESSES },
    domains: { domains: [] },
    "forward-targets": { targets: [] },
  };
  for (const [path, json] of Object.entries(settings)) {
    await s.page.route(`${app.origin}/api/${path}`, (route) =>
      route.request().method() === "GET" ? route.fulfill({ json }) : route.fallback(),
    );
  }
  await s.page.reload();
  await s.page.locator(`[data-message-row="note3"]`).waitFor();
});

afterAll(async () => {
  await s.page.context().close();
  await shutdown();
  await app.stop();
});

/**
 * Visible targets whose hit area is smaller than 44 x 44 CSS px. A field's target is its whole
 * frame (a tap anywhere in it focuses the input), a list row's checkbox is its selection cell,
 * and a list item's link is the whole row (Astryx's invisible anchor pattern). A smaller box is measured by where a tap still lands on it: Astryx grows a checkbox or a
 * switch under a coarse pointer with an invisible hit area around its press box.
 */
const measureTargets = () =>
  s.page.evaluate(() => {
    const small: string[] = [];
    const TARGETS =
      "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=switch], [role=tab], [role=menuitem], [role=option]";
    const targets = document.querySelectorAll(TARGETS);
    for (const el of targets) {
      const box =
        el.closest(
          ".astryx-selector, .astryx-tokenizer, .astryx-text-input, .astryx-text-area, [data-select-cell]",
        ) ??
        (el.matches("a") ? el.closest(".astryx-list-item") : null) ??
        el;
      const r = box.getBoundingClientRect();
      // Visually hidden inputs and the skip link: their visible control is checked instead.
      if (r.width <= 2 || r.height <= 2 || getComputedStyle(el).visibility === "hidden") continue;
      if (r.bottom <= 0 || r.top >= innerHeight) continue;
      if (r.width >= 44 && r.height >= 44) continue;
      // A press box counts only when it holds this one target (a checkbox, a switch), not a
      // group such as a segmented control's track.
      const box0 = el.closest("[data-astryx-press-box]");
      const press = box0 && box0.querySelectorAll(TARGETS).length === 1 ? box0 : null;
      const owns = (hit: Element | null) =>
        hit !== null && (box.contains(hit) || press?.contains(hit) === true);
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const reach = (dx: number, dy: number) => {
        let d = 0;
        while (d < 30 && owns(document.elementFromPoint(cx + dx * (d + 1), cy + dy * (d + 1)))) d++;
        return d;
      };
      const width = reach(-1, 0) + reach(1, 0) + 1;
      const height = reach(0, -1) + reach(0, 1) + 1;
      if (width < 44 || height < 44) {
        const name = el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30);
        small.push(`${el.tagName.toLowerCase()} "${name}" ${width}x${height}`);
      }
    }
    return small;
  });

/** The small targets once layout has settled: Astryx sizes a hit area after it measures. */
async function smallTargets(): Promise<string[]> {
  let small = await measureTargets();
  for (let i = 0; i < 20 && small.length > 0; i++) {
    await s.page.waitForTimeout(100);
    small = await measureTargets();
  }
  return small;
}

/**
 * Elements showing exactly `text` that are cut: past the viewport, past an ancestor that clips,
 * or wider than their own box.
 */
const cutText = (text: string) =>
  s.page.getByText(text, { exact: true }).evaluateAll(
    (all) =>
      all.filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > innerWidth + 0.5 || el.scrollWidth > el.clientWidth + 1) return true;
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (
            getComputedStyle(p).overflowX !== "visible" &&
            r.right > p.getBoundingClientRect().right + 0.5
          )
            return true;
        }
        return false;
      }).length,
  );

const go = async (path: string, ready: string) => {
  await s.page.goto(`${app.origin}${path}`);
  await s.page.locator(ready).first().waitFor();
};

describe("phone end to end", () => {
  test("gives every target at least 44 x 44 px under a coarse pointer", async () => {
    expect(await s.page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    expect(await smallTargets()).toEqual([]);
    // The checkboxes show in selection mode. A tap beside the 24 px checkbox selects the row and
    // does not open the message.
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    await s.page.locator("[data-select-cell]").first().waitFor();
    expect(await smallTargets()).toEqual([]);
    const cell = s.page.locator(`[data-message-row="note1"] [data-select-cell]`);
    expect(await cell.count()).toBe(1);
    const box = await rect(cell);
    await s.page.touchscreen.tap(box.left + 4, box.top + 4);
    await s.page.getByText("Selected: 1").waitFor();
    expect(s.page.url()).toBe(`${app.origin}/`);
    await s.page.getByRole("button", { name: "Open navigation" }).click();
    await s.page.getByRole("link", { name: "Settings" }).waitFor();
    expect(await smallTargets()).toEqual([]);
    await s.page.keyboard.press("Escape");
    for (const [path, ready] of [
      ["/?m=long", "text=Hello."],
      ["/?compose=phone", "[data-compose]"],
      ["/settings/addresses", `text=${LONG}`],
      ["/settings", "text=API keys"],
    ] as [string, string][]) {
      await go(path, ready);
      expect([path, await smallTargets()]).toEqual([path, []]);
    }
  });

  test("keeps the app name whole and moves the language and theme buttons to the drawer", async () => {
    await go("/", `[data-message-row="note3"]`);
    const bar = s.page.getByRole("navigation", { name: "Main navigation" });
    expect(await bar.getByRole("combobox").count()).toBe(0);
    const name = bar.getByText("MelodyMail", { exact: true });
    for (const width of [PHONE.width, 360]) {
      await s.page.setViewportSize({ width, height: PHONE.height });
      expect([width, await name.evaluate((el) => el.scrollWidth <= el.clientWidth)]).toEqual([
        width,
        true,
      ]);
    }
    await s.page.setViewportSize(PHONE);
    // The two menus left the app bar for the end of the drawer.
    expect(await bar.getByRole("button", { name: /^(Language|Theme):/ }).count()).toBe(0);
    await s.page.getByRole("button", { name: "Open navigation" }).click();
    const drawer = s.page.getByRole("dialog");
    await drawer.getByRole("link", { name: "Settings" }).waitFor();
    await drawer.getByRole("button", { name: "Language: English" }).waitFor();
    await drawer.getByRole("button", { name: "Theme: System" }).waitFor();
    expect(await drawer.getByRole("combobox").count()).toBe(0);
    // The drawer panel pads by the safe area on the top, the bottom and its screen edge. A
    // browser here reports every inset as 0, so this reads the rules that apply to the panel.
    const insets = await drawer.evaluate((dialog) => {
      const panel = dialog.querySelector(":scope > [tabindex='-1']");
      const found = new Set<string>();
      for (const sheet of document.styleSheets) {
        for (const rule of sheet.cssRules) {
          if (!(rule instanceof CSSStyleRule) || !panel?.matches(rule.selectorText)) continue;
          for (const side of ["top", "bottom", "left", "right"]) {
            const value = rule.style.getPropertyValue(`padding-${side}`);
            if (value.includes(`safe-area-inset-${side}`)) found.add(side);
          }
        }
      }
      const edge = dialog.getAttribute("data-side") === "start" ? "left" : "right";
      return { edge, found: [...found].sort() };
    });
    expect(insets.found).toEqual(["bottom", insets.edge, "top"].sort());
    await s.page.keyboard.press("Escape");
  });

  test("switches theme and language from their menus in the drawer, the current choice checked", async () => {
    await go("/", `[data-message-row="note3"]`);
    await s.page.getByRole("button", { name: "Open navigation" }).click();
    const bar = s.page.getByRole("dialog");
    await bar.getByRole("link", { name: "Settings" }).waitFor();
    const choices = async (button: string) => {
      await bar.getByRole("button", { name: button }).click();
      const items = s.page.getByRole("menuitemradio");
      await items.first().waitFor();
      return items.evaluateAll((all) =>
        all.map(
          (el) =>
            `${el.textContent?.trim()}${el.getAttribute("aria-checked") === "true" ? " *" : ""}`,
        ),
      );
    };
    // The theme button's icon shows the current mode.
    const glyph = (name: string) =>
      bar
        .getByRole("button", { name })
        .locator("svg")
        .evaluate((svg) => svg.innerHTML);
    const systemGlyph = await glyph("Theme: System");
    expect(await choices("Theme: System")).toEqual(["System *", "Light", "Dark"]);
    await s.page.getByRole("menuitemradio", { name: "Dark" }).click();
    await bar.getByRole("button", { name: "Theme: Dark" }).waitFor();
    expect(await glyph("Theme: Dark")).not.toBe(systemGlyph);
    expect(await s.page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
    expect(await s.page.evaluate(() => localStorage.getItem("melodymail.mode"))).toBe("dark");
    expect(await choices("Theme: Dark")).toEqual(["System", "Light", "Dark *"]);
    await s.page.getByRole("menuitemradio", { name: "System" }).click();
    await bar.getByRole("button", { name: "Theme: System" }).waitFor();

    expect(await choices("Language: English")).toEqual(["简体中文", "English *", "日本語"]);
    await s.page.getByRole("menuitemradio", { name: "日本語" }).click();
    await bar.getByRole("button", { name: "言語：日本語" }).waitFor();
    expect(await s.page.evaluate(() => localStorage.getItem("melodymail.locale"))).toBe("ja-JP");
    expect(await choices("言語：日本語")).toEqual(["简体中文", "English", "日本語 *"]);
    await s.page.getByRole("menuitemradio", { name: "English" }).click();
    await bar.getByRole("button", { name: "Language: English" }).waitFor();
  });

  test("wraps a long address in a settings row, clear of its actions", async () => {
    await go("/settings/addresses", `text=${LONG}`);
    expect(await cutText(LONG)).toBe(0);
    const value = await rect(s.page.getByText(LONG, { exact: true }));
    const row = s.page.getByRole("listitem").filter({ hasText: LONG });
    const width = await s.page.evaluate(() => innerWidth);
    // The actions sit below the fields, never on a line the value needs.
    const buttons = await row.getByRole("button").all();
    expect(buttons.length).toBe(2);
    for (const button of buttons)
      expect((await rect(button)).top).toBeGreaterThanOrEqual(value.bottom);
    expect(await s.page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

  test("keeps a code on one line in a stacked row", async () => {
    await go("/settings/domains/example.com", "text=mx.test.example");
    const type = s.page.getByText("MX", { exact: true });
    expect(await type.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe("nowrap");
    const host = s.page.getByText("mx.test.example", { exact: true });
    expect(await host.evaluate((el) => getComputedStyle(el).whiteSpace)).not.toBe("nowrap");
  });

  test("lists the settings sections at /settings", async () => {
    await go("/settings", "text=API keys");
    expect(s.page.url()).toBe(`${app.origin}/settings`);
    expect(await s.page.locator(".astryx-list-item").count()).toBe(8);
    const main = s.page.getByRole("main");
    expect(await main.getByRole("heading", { level: 1 }).textContent()).toBe("Settings");
    expect(await main.getByRole("link").allTextContents()).toEqual([
      "Domains",
      "Addresses",
      "Forwarding",
      "Rules",
      "Spam senders",
      "Notifications",
      "Security",
      "API keys",
    ]);
    // The whole row is the link: a tap at its start, away from the label, opens the section.
    const row = await rect(s.page.locator(".astryx-list-item").filter({ hasText: "Rules" }));
    await s.page.touchscreen.tap(row.left + 2, row.top + 2);
    await s.page.waitForURL("**/settings/rules");
  });

  test("keeps a long sender address on screen in the reader", async () => {
    await go("/?m=long", "text=Hello.");
    expect(await s.page.getByText(SENDER, { exact: true }).count()).toBeGreaterThan(0);
    expect(await cutText(SENDER)).toBe(0);
    // A bare address without a display name wraps too (owner ruling 2026-11-17).
    app.store.set(
      "bare",
      message("bare", LONG_MAIL, "Bare sender", Date.now() + 1500, { from: SENDER }),
    );
    await go("/?m=bare", "text=Hello.");
    expect(await s.page.getByText(SENDER, { exact: true }).count()).toBeGreaterThan(0);
    expect(await cutText(SENDER)).toBe(0);
    app.store.delete("bare");
  });

  test("reflows a 640 px newsletter to the width of the mail frame", async () => {
    await go("/?m=wide", "iframe");
    const frame = s.page.frameLocator("iframe");
    await frame.locator("#wide").waitFor();
    const iframe = s.page.locator("iframe");
    expect(await iframe.getAttribute("sandbox")).toBe(
      "allow-popups allow-popups-to-escape-sandbox",
    );
    const widths = await frame.locator("html").evaluate((html) => ({
      scroll: html.scrollWidth,
      client: html.clientWidth,
      innerTable: document.querySelector("table table")?.getBoundingClientRect().width ?? 0,
    }));
    expect(widths.client).toBeLessThan(PHONE.width);
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
    // An already-responsive multi-column table keeps its width instead of shrinking to its text.
    expect(widths.innerTable).toBeGreaterThan(widths.client * 0.8);
    // The narrowed picture keeps its 3:1 shape.
    const picture = await frame.locator("img").evaluate((img) => {
      const r = img.getBoundingClientRect();
      return r.width / r.height;
    });
    expect(picture).toBeCloseTo(3, 1);
  });

  test("reflows fixed corporate styles, collapses blocked image columns, and keeps desktop layout", async () => {
    await go("/?m=corporate", "iframe");
    const frame = s.page.frameLocator("iframe");
    await frame.locator("#delivery").waitFor();
    const iframe = s.page.locator("iframe");
    expect(await iframe.getAttribute("sandbox")).toBe(
      "allow-popups allow-popups-to-escape-sandbox",
    );
    const phone = await frame.locator("html").evaluate((html) => {
      const scroll = Math.max(html.scrollWidth, document.body.scrollWidth);
      const client = html.clientWidth;
      const element = (selector: string) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error(`missing fixture element: ${selector}`);
        return el;
      };
      const box = (selector: string) => element(selector).getBoundingClientRect();
      const style = (selector: string) => getComputedStyle(element(selector));
      const compact = box("#compact");
      const shipTable = box("#shipping");
      const shipH2 = box("#ship-h2");
      const shipC2 = box("#ship-c2");
      const shipF2 = box("#ship-f2");
      const invTable = box("#invoice");
      const invH2 = box("#inv-h2");
      const invC2 = box("#inv-c2");
      const invF2 = box("#inv-f2");
      const capTable = box("#captioned");
      const cap = box("#cap");
      const htmlStyle = getComputedStyle(html);
      const textSizeAdjust =
        htmlStyle.getPropertyValue("text-size-adjust") ||
        htmlStyle.getPropertyValue("-webkit-text-size-adjust");
      return {
        scroll,
        client,
        infoWidth: box("td.info").width,
        textRight: box("#delivery").right,
        compactWidth: Math.round(compact.width),
        compactBg: style("#compact-cell").backgroundColor,
        conditionalWidth: Math.round(box("#css-compact").width),
        conditionalInset: box("#css-compact").left - box("#css-compact-wrapper").left,
        attrOnlyWidth: Math.round(box("#attr-only").width),
        attrOnlyBg: style("#attr-only-cell").backgroundColor,
        hiddenDisplay: style("#hidden-table").display,
        genAfter: getComputedStyle(element("#gen"), "::after").content,
        besideSameRow: Math.round(box("#beside").top) < Math.round(compact.bottom),
        preWhiteSpace: style("#code").whiteSpace,
        blockedDisplay: style("td.icon img").display,
        shipWidth: shipTable.width,
        shipHeaderBodyDelta: Math.abs(shipH2.left - shipC2.left),
        shipHeaderFooterDelta: Math.abs(shipH2.left - shipF2.left),
        shipRight: Math.max(shipH2.right, shipC2.right, shipF2.right),
        shipRightGap: shipTable.right - shipC2.right,
        invWidth: invTable.width,
        invHeaderBodyDelta: Math.abs(invH2.left - invC2.left),
        invHeaderFooterDelta: Math.abs(invH2.left - invF2.left),
        invRightGap: invTable.right - invC2.right,
        capBelowBody: cap.top >= box("#captioned > tbody").bottom - 1,
        capWidthGap: capTable.width - cap.width,
        capRightGap: capTable.right - box("#cap-c2").right,
        buttonRight: box("#button").right,
        buttonWidth: box("#button").width,
        textSizeAdjust,
      };
    });
    expect(phone.client).toBeLessThan(PHONE.width);
    expect(phone.scroll).toBeLessThanOrEqual(phone.client);
    expect(phone.textRight).toBeLessThanOrEqual(phone.client + 0.5);
    expect(phone.infoWidth).toBeGreaterThan(phone.client * 0.65);
    expect(phone.compactWidth).toBe(120);
    expect(phone.compactBg).toBe("rgb(0, 128, 0)");
    expect(phone.conditionalWidth).toBe(120);
    expect(phone.conditionalInset).toBe(0);
    expect(phone.attrOnlyWidth).toBe(120);
    expect(phone.attrOnlyBg).toBe("rgb(0, 0, 255)");
    expect(phone.hiddenDisplay).toBe("none");
    expect(phone.genAfter).toBe('".card{width:120px;}"');
    expect(phone.besideSameRow).toBe(true);
    expect(phone.preWhiteSpace).toBe("pre-wrap");
    expect(phone.blockedDisplay).toBe("none");
    expect(phone.shipWidth).toBeGreaterThan(phone.client * 0.75);
    expect(phone.shipHeaderBodyDelta).toBeLessThan(1);
    expect(phone.shipHeaderFooterDelta).toBeLessThan(1);
    expect(phone.shipRight).toBeLessThanOrEqual(phone.client + 0.5);
    expect(phone.shipRightGap).toBeLessThan(16);
    expect(phone.invWidth).toBeGreaterThan(phone.client * 0.75);
    expect(phone.invHeaderBodyDelta).toBeLessThan(1);
    expect(phone.invHeaderFooterDelta).toBeLessThan(1);
    expect(phone.invRightGap).toBeLessThan(16);
    expect(phone.capBelowBody).toBe(true);
    expect(phone.capWidthGap).toBeLessThanOrEqual(2);
    expect(phone.capRightGap).toBeLessThan(16);
    // The 560 px inline-block button in a table cell narrows instead of widening the table.
    expect(phone.buttonRight).toBeLessThanOrEqual(phone.client + 0.5);
    expect(phone.buttonWidth).toBeGreaterThan(phone.client * 0.75);
    expect(phone.textSizeAdjust).toBe("100%");

    // On a desktop reading pane (> 640 px), fixed table widths (even nested), selector matching
    // on raw `style` / absent `style`, and sender <pre> rules all stay intact.
    const desktop = await openSession(app.origin, "/?m=corporate", {
      isolated: true,
      prepare: async (p) => {
        await p.setViewportSize({ width: 1600, height: 900 });
      },
    });
    try {
      const desktopFrame = desktop.page.frameLocator("iframe");
      await desktopFrame.locator("#delivery").waitFor();
      const wide = await desktopFrame.locator("html").evaluate((html) => {
        const codeEl = document.querySelector("#code");
        const compactCell = document.querySelector("#compact-cell");
        const attrOnlyCell = document.querySelector("#attr-only-cell");
        if (!codeEl || !compactCell || !attrOnlyCell) throw new Error("missing desktop elements");
        return {
          frameWidth: html.clientWidth,
          outerWidth: Math.round(
            document.querySelector("table.outer")?.getBoundingClientRect().width ?? 0,
          ),
          nestedAttrWidth: Math.round(
            document.querySelector("#nested-attr")?.getBoundingClientRect().width ?? 0,
          ),
          nestedInlineWidth: Math.round(
            document.querySelector("#nested-inline")?.getBoundingClientRect().width ?? 0,
          ),
          compactBg: getComputedStyle(compactCell).backgroundColor,
          attrOnlyBg: getComputedStyle(attrOnlyCell).backgroundColor,
          preWhiteSpace: getComputedStyle(codeEl).whiteSpace,
          buttonWidth: Math.round(
            document.querySelector("#button")?.getBoundingClientRect().width ?? 0,
          ),
        };
      });
      expect(wide.frameWidth).toBeGreaterThan(640);
      expect(wide.outerWidth).toBe(640);
      expect(wide.nestedAttrWidth).toBe(600);
      expect(wide.nestedInlineWidth).toBe(600);
      expect(wide.compactBg).toBe("rgb(0, 128, 0)");
      expect(wide.attrOnlyBg).toBe("rgb(0, 0, 255)");
      expect(wide.preWhiteSpace).toBe("pre");
      expect(wide.buttonWidth).toBe(560);
    } finally {
      await desktop.page.close();
    }
  });

  test("puts the rarer reader actions under More", async () => {
    await go("/?m=long", "text=Hello.");
    const bar = s.page.getByRole("toolbar", { name: "Message actions" });
    expect(await bar.getByRole("button").evaluateAll((b) => b.map((e) => e.ariaLabel))).toEqual([
      "Back to the list",
      "Reply",
      "Archive",
      "Move to Trash",
      "More actions",
    ]);
    await bar.getByRole("button", { name: "More actions" }).click();
    const menu = s.page.getByRole("menu");
    await menu.waitFor();
    expect(await menu.getByRole("menuitem").allTextContents()).toEqual([
      "Reply all",
      "Forward",
      "Star",
      "Mark as unread",
      "Report spam",
    ]);
    await menu.getByRole("menuitem", { name: "Star" }).click();
    await menu.waitFor({ state: "hidden" });
    await s.page.waitForFunction(() => document.querySelector('[aria-label="Unstar"]') === null);
    expect(app.patches.at(-1)).toEqual({ path: "/api/messages/long", body: { starred: true } });
  });

  test("names the dark reading state in the phone More menu", async () => {
    await s.page.evaluate(() => localStorage.setItem("melodymail.mode", "dark"));
    await go("/?m=wide", "iframe");
    await s.page.frameLocator("iframe").locator("#wide").waitFor();
    const more = s.page
      .getByRole("toolbar", { name: "Message actions" })
      .getByRole("button", { name: "More actions" });
    const dark = s.page.getByRole("menuitemcheckbox", { name: "Dark reading" });
    await more.click();
    expect(await dark.getAttribute("aria-checked")).toBe("false");
    await dark.click();
    await s.page.keyboard.press("Escape");
    await s.page.getByRole("menu").waitFor({ state: "hidden" });
    await more.click();
    expect(await dark.getAttribute("aria-checked")).toBe("true");
    await s.page.keyboard.press("Escape");
    await s.page.evaluate(() => localStorage.removeItem("melodymail.mode"));
  });

  test("puts star and read state in the list's More menu", async () => {
    await go("/", `[data-message-row="note3"]`);
    const bar = s.page.getByRole("toolbar", { name: "Actions on selected messages" });
    expect(await bar.count()).toBe(0);
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    expect(await bar.getByRole("button").evaluateAll((b) => b.map((e) => e.ariaLabel))).toEqual([
      "Archive",
      "Move to Trash",
      "More actions",
    ]);
  });

  test("keeps one browser bar colour that follows a manual theme", async () => {
    const metas = () =>
      s.page.evaluate(() =>
        [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => [
          m.getAttribute("content"),
          m.getAttribute("media"),
        ]),
      );
    expect(await metas()).toEqual([["#f2f4f8", null]]);
    await s.page.evaluate(() => localStorage.setItem("melodymail.mode", "dark"));
    await go("/", `[data-message-row="note3"]`);
    await s.page.waitForFunction(
      () =>
        document.querySelector('meta[name="theme-color"]')?.getAttribute("content") !== "#f2f4f8",
    );
    expect(await metas()).toEqual([["#12151c", null]]);
    const head = await s.page.evaluate(() => ({
      viewport: document.querySelector('meta[name="viewport"]')?.getAttribute("content"),
      statusBar: document
        .querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
        ?.getAttribute("content"),
    }));
    expect(head).toEqual({
      viewport: "width=device-width, initial-scale=1, viewport-fit=cover",
      statusBar: "black-translucent",
    });
  });

  test("paints html and body in the theme body colour, light and dark", async () => {
    const colours = () =>
      s.page.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.backgroundColor = "var(--color-background-body)";
        document.body.append(probe);
        const theme = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          theme,
          html: getComputedStyle(document.documentElement).backgroundColor,
          body: getComputedStyle(document.body).backgroundColor,
        };
      });
    for (const mode of ["light", "dark"]) {
      await s.page.evaluate((m) => localStorage.setItem("melodymail.mode", m), mode);
      await go("/", `[data-message-row="note3"]`);
      const found = await colours();
      expect([mode, found.html, found.body]).toEqual([mode, found.theme, found.theme]);
    }
    await s.page.evaluate(() => localStorage.removeItem("melodymail.mode"));
  });

  test("fills the screen with the app shell, by the large viewport in an iPhone Home Screen app", async () => {
    await go("/", `[data-message-row="note3"]`);
    // Chromium is never an iOS Home Screen app, so this reads the rule that applies there.
    const found = await s.page.evaluate(() => {
      const shell = document.querySelector(".astryx-app-shell");
      const standalone: string[] = [];
      const visit = (rules: CSSRuleList, conditions: string[]) => {
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
            visit(rule.cssRules, [...conditions, rule.conditionText.replace(/\s+/g, "")]);
          } else if (rule instanceof CSSStyleRule && rule.selectorText === ":root") {
            const value = rule.style.getPropertyValue("--app-shell-height").trim();
            if (value) standalone.push(`${conditions.join(" & ")} => ${value}`);
          }
        }
      };
      for (const sheet of document.styleSheets) visit(sheet.cssRules, []);
      const shellHeight = () => shell?.getBoundingClientRect().height;
      const inTab = shellHeight();
      // The shell takes its height from the variable those rules set.
      document.documentElement.style.setProperty("--app-shell-height", "500px");
      const fromRule = shellHeight();
      document.documentElement.style.removeProperty("--app-shell-height");
      return { inTab, fromRule, viewport: window.innerHeight, rules: standalone };
    });
    expect([found.inTab, found.fromRule]).toEqual([found.viewport, 500]);
    expect(found.rules).toEqual([
      " => 100dvh",
      "(display-mode:standalone) & (-webkit-touch-callout:none) => 100lvh",
    ]);
  });
});

describe("phone list", () => {
  const checkboxes = () => s.page.locator("[data-select-cell]");
  const bulkBar = () => s.page.getByRole("toolbar", { name: "Actions on selected messages" });

  test("puts Refresh and Select in the title row and floats Compose", async () => {
    await go("/", `[data-message-row="note3"]`);
    const title = await rect(s.page.getByRole("heading", { level: 1, name: "Inbox" }));
    for (const name of ["Refresh", "Select"]) {
      const box = await rect(s.page.getByRole("button", { name, exact: true }));
      expect([name, box.top >= title.top - 20 && box.bottom <= title.bottom + 20]).toEqual([
        name,
        true,
      ]);
    }
    const compose = s.page.getByRole("button", { name: "Compose", exact: true });
    expect(await compose.count()).toBe(1);
    expect(
      await compose.evaluate((el) => getComputedStyle(el.parentElement as Element).position),
    ).toBe("fixed");
    const box = await rect(compose);
    const view = await s.page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    expect(view.w - box.right).toBeLessThan(40);
    expect(view.h - box.bottom).toBeLessThan(40);
    await compose.tap();
    await s.page.locator("[data-compose]").waitFor();
  });

  test("lets the list scroll clear of the floating Compose", async () => {
    for (let i = 0; i < 14; i++)
      app.store.set(
        `fill${i}`,
        message(`fill${i}`, LONG_MAIL, `Filler ${i}`, Date.now() - 100000 - i),
      );
    await s.page.goto(`${app.origin}/`);
    await s.page.locator(`[data-message-row="fill13"]`).waitFor();
    await s.page.locator(`[data-message-row="fill13"]`).evaluate((row) => {
      for (let p = row.parentElement; p; p = p.parentElement) p.scrollTop = p.scrollHeight;
    });
    const last = await rect(s.page.locator(`[data-message-row="fill13"]`));
    const fab = await rect(s.page.getByRole("button", { name: "Compose", exact: true }));
    expect(last.bottom).toBeLessThanOrEqual(fab.top);
    for (let i = 0; i < 14; i++) app.store.delete(`fill${i}`);
  });

  test("enters selection mode with Select and leaves it with Done", async () => {
    await go("/", `[data-message-row="note3"]`);
    expect(await checkboxes().count()).toBe(0);
    expect(await bulkBar().count()).toBe(0);
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    await bulkBar().waitFor();
    expect(await checkboxes().count()).toBeGreaterThan(0);
    expect(await s.page.getByRole("button", { name: "Compose", exact: true }).count()).toBe(0);
    // A tap on a row selects it and does not open it; clearing the last one leaves the mode.
    const point = await rowPoint(s.page, "note1");
    await s.page.touchscreen.tap(point.x, point.y);
    await s.page.getByText("Selected: 1").waitFor();
    expect(s.page.url()).toBe(`${app.origin}/`);
    await s.page.touchscreen.tap(point.x, point.y);
    await bulkBar().waitFor({ state: "detached" });
    expect(await checkboxes().count()).toBe(0);
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    await s.page.getByRole("button", { name: "Done", exact: true }).tap();
    await bulkBar().waitFor({ state: "detached" });
  });

  test("shows the Trash note as a folder row outside selection mode", async () => {
    app.store.set("gone", message("gone", LONG_MAIL, "Gone", Date.now(), { trashed: true }));
    await go("/trash", `[data-message-row="gone"]`);
    const note = s.page.getByText("Mail in Trash for 30 days is deleted forever.");
    await note.waitFor();
    expect(await bulkBar().count()).toBe(0);
    // Empty Trash sits in the folder row, so it is reachable outside selection mode.
    const empty = s.page.getByRole("button", { name: "Empty Trash" });
    // Its label is whole: the note wraps instead of squeezing the button.
    expect(
      await empty.evaluate((el) =>
        [el, ...el.querySelectorAll("*")].every((e) => e.scrollWidth <= e.clientWidth + 1),
      ),
    ).toBe(true);
    await s.page.getByRole("button", { name: "Empty Trash" }).tap();
    await s.page.getByRole("alertdialog").getByText("Empty Trash?").waitFor();
    await s.page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).tap();
    await s.page.getByRole("alertdialog").waitFor({ state: "detached" });
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    await bulkBar().waitFor();
    app.store.delete("gone");
  });

  test("hides the Message and Date header row outside selection mode", async () => {
    await go("/", `[data-message-row="note3"]`);
    const header = s.page.getByRole("columnheader", { name: "Message" });
    expect(await header.count()).toBe(0);
    // The columns keep their widths: the sender starts near the left edge, not behind a gap.
    const sender = await rect(s.page.locator(`[data-message-row="note3"]`).getByText("Sender"));
    expect(sender.left).toBeLessThan(60);
    await s.page.getByRole("button", { name: "Select", exact: true }).tap();
    await header.waitFor();
    await s.page.getByRole("button", { name: "Done", exact: true }).tap();
    await header.waitFor({ state: "detached" });
  });
});
