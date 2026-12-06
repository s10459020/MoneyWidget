"""Chromium DOM/visual check with synthetic data, not iOS WebView or device acceptance."""
from pathlib import Path
from playwright.sync_api import sync_playwright
base=Path(__file__).resolve().parents[1]/'evidence'
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,color_scheme='light')
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content((base/'gui-synthetic-preview.html').read_text())
    page.get_by_text('$4800',exact=True).wait_for();page.screenshot(path=str(base/'gui-home.png'),full_page=True)
    page.get_by_role('button',name='編輯',exact=True).first.click()
    assert page.get_by_label('扣款 1（選填）').input_value()==''
    assert page.get_by_label('扣款 2（選填）').input_value()=='100'
    page.screenshot(path=str(base/'gui-edit.png'),full_page=True)
    page.get_by_label('項目名稱').fill('未儲存')
    page.get_by_role('button',name='取消',exact=True).click()
    assert page.get_by_role('dialog').is_visible()
    page.get_by_role('dialog').get_by_role('button',name='取消',exact=True).click()
    assert page.get_by_label('項目名稱').input_value()=='未儲存'
    page.get_by_role('button',name='取消',exact=True).click();page.get_by_role('dialog').get_by_role('button',name='確認',exact=True).click()
    assert page.get_by_text('餐飲',exact=True).is_visible()
    assert not page.evaluate('!!queued')
    page.get_by_role('button',name='編輯',exact=True).first.click()
    page.get_by_label('扣款 2（選填）').fill('250')
    page.get_by_role('button',name='儲存',exact=True).click()
    msg=page.evaluate('queued');assert msg['fields']['debits']==['','250'] and msg['generation']==7
    assert page.evaluate('pending');page.evaluate("window.mwResult({ok:false,message:'STALE_GENERATION'})")
    assert page.get_by_text('STALE_GENERATION').is_visible()
    page.get_by_role('button',name='編輯',exact=True).first.click()
    page.get_by_role('button',name='＋ 新增入帳規則').click()
    page.get_by_label('入帳金額').fill('5000');page.get_by_label('每 N 個週期').fill('1');page.get_by_label('起始日期').fill('2026-12-28')
    page.screenshot(path=str(base/'gui-rule.png'),full_page=True)
    page.get_by_role('button',name='取消',exact=True).click()
    page.get_by_role('button',name='刪除項目').click();assert page.get_by_role('dialog').is_visible();page.get_by_role('dialog').get_by_role('button',name='取消').click()
    assert not errors,errors
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    print('PASS Chromium DOM: home, two independent slots, dirty form cancel, submit generation, conflict feedback, rule editor, delete cancellation, no JS errors, no horizontal overflow')
    browser.close()
