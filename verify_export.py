"""After npm run export, verify the handoff and exercise Folio offline."""
import json
import re
from pathlib import Path
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parent
standalone = root / 'exports' / 'Folio.html'
archive = root / 'exports' / 'Folio-source.zip'


def check_files():
    index = (root / 'index.html').read_bytes()
    assert standalone.read_bytes().startswith(index + b'\n<!-- Third-party notices')
    with ZipFile(archive) as bundle:
        assert bundle.testzip() is None
        names = bundle.namelist()
        assert len(names) == len(set(names))
        for entry in names:
            name = Path(entry)
            assert name.parts[0] == 'Folio' and '..' not in name.parts
            assert not {'node_modules', 'exports', '.venv', '.git', '.env'} & set(name.parts)
            if entry != 'Folio/THIRD_PARTY_NOTICES.txt':
                assert bundle.read(entry) == (root / name.relative_to('Folio')).read_bytes(), entry
        for source in ('index.html','editor.js','backup.js','find.js','snippets.js','test_editor.py','PROGRESS.md',
                       'THIRD_PARTY_NOTICES.txt','package-lock.json','AGENTS.md','README.md','verify_export.py',
                       'duplicates.js','images-view.js','image-store.js','manifest.webmanifest','icon-512.png','tests/node/helpers.js','tests/node/workspace.test.js'):
            assert bundle.read('Folio/'+source)
    print('Standalone build, ZIP integrity and source contents passed', flush=True)


def offline(engine, width, previous=None):
    with engine.launch() as browser, browser.new_context(offline=engine.name=='chromium', has_touch=width < 1000,
            viewport={'width':width,'height':940}) as context:
        errors, requests = [], []
        # WebKit's offline emulator also rejects navigation to file: URLs.
        # Block all HTTP(S) requests before opening either local file.
        context.route(re.compile('^https?://'),lambda route: route.abort('internetdisconnected'))
        context.on('request',lambda r: requests.append(r.resource_type) if r.url.startswith(('http:', 'https:')) else None)
        page = context.new_page()
        page.set_default_timeout(10000)
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.goto(standalone.as_uri())
        body = page.locator('.tiptap')
        expect(body.locator('h1')).to_have_count(3)
        page.locator('#banner button').last.click()
        page.locator('#more').click()
        page.get_by_role('button',name='Copy rounds for today').click()
        page.locator('#round').click()
        page.get_by_role('button',name='Next patient').click()
        expect(body.locator('h1:visible')).to_contain_text('Bed 07')
        body.locator('p:visible').first.click()
        page.keyboard.press('End')
        page.keyboard.insert_text(' Fictional offline edit.')
        page.keyboard.press('Control+s')
        expect(page.locator('#status')).to_have_text('Saved locally')
        page.reload()
        expect(body).to_contain_text('Fictional offline edit.')
        page.keyboard.press('Control+f')
        page.locator('#findBar input').fill('Fictional offline edit.')
        expect(page.locator('#findBar output')).to_have_text('1 of 1')
        page.keyboard.press('Escape')
        if engine.name=='chromium':
            body.locator('p:visible').first.click()
            page.keyboard.press('End')
            page.locator('#more').click()
            page.get_by_role('button',name='Insert snippet').click()
            page.get_by_label('Text to insert').fill(' Reusable fictional wording.')
            page.get_by_label('Save a new snippet').fill('Offline test')
            page.get_by_role('button',name='Insert and save snippet').click()
            expect(page.locator('#status')).to_have_text('Saved locally')
            expect(body).to_contain_text('Reusable fictional wording.')
        page.locator('#more').click()
        page.get_by_role('button',name='Handoff sheet').click()
        expect(page.locator('dialog .handoff tbody tr')).to_have_count(3)
        page.locator('#close').click()
        page.set_viewport_size({'width':320,'height':750})
        page.locator('#expand').click()
        page.locator('#backup').click()
        with page.expect_download() as result:
            page.locator('#plainBackup').click()
        assert 'Fictional offline edit.' in result.value.path().read_text(encoding='utf-8')
        assert page.evaluate('document.body.scrollWidth <= innerWidth')
        passphrase = 'fictional cross-browser test'
        page.locator('#protectBackup').click()
        page.get_by_label('Backup password',exact=True).fill(passphrase)
        page.get_by_label('Confirm password').fill(passphrase)
        with page.expect_download() as protected:
            page.get_by_role('button',name='Download encrypted backup').click()
        data = protected.value.path().read_bytes()
        assert b'Fictional offline edit.' not in data

        picker = page.get_by_label('Backup file')
        if previous:
            picker.set_input_files({'name':'other.folio','mimeType':'application/octet-stream','buffer':previous})
            page.get_by_label('Backup password',exact=True).fill(passphrase)
            page.get_by_role('button',name='Unlock and restore').click()
            expect(page.locator('dialog')).to_be_hidden()
            expect(page.locator('#toast')).to_have_text('6 documents restored')
            expect(page.get_by_role('button',name='Snippet · Offline test')).to_have_count(1)
            page.locator('#find').fill('Fictional offline edit.')
            expect(page.locator('nav .match')).to_have_count(2)
            page.locator('#find').fill('')
            page.locator('#backup').click()
            print('Encrypted backup transferred from Chromium to WebKit',flush=True)

        # A large synthetic restore through the file picker also checks the
        # search highlight limit, and that a hidden patient's hits never leak.
        html = ''.join(
            f'<h1 data-band="patient">Bed {i} <strong>Example {i}</strong></h1><p>Summary</p>' +
            ''.join(f'<h2 data-band="{k}">Section {k}</h2><p>' + 'Fictional sentence. '*6 + '</p>'
                    for k in range(10)) for i in range(1000,1100))
        sample = {'folio':1,'docs':[{'id':'many','created':1,'rounds':True,'folder':'NICU',
            'roomsScanned':True,'versions':[{'title':'Fictional hundred','at':1,'html':html}]}]}
        picker.set_input_files({'name':'large.json','mimeType':'application/json','buffer':json.dumps(sample).encode()})
        expect(page.locator('dialog')).to_be_hidden()
        page.get_by_role('button',name='Fictional hundred').click()
        expect(body.locator('h1')).to_have_count(100)
        page.locator('#findNote').click()
        page.locator('#findBar input').fill('fictional sentence')
        expect(page.locator('#findBar output')).to_have_text('1 of 6000')
        page.keyboard.press('Shift+Enter')
        expect(page.locator('#findBar output')).to_have_text('6000 of 6000')
        expect(body.locator('.currentHit')).to_be_in_viewport()
        page.locator('#round').click()
        expect(page.locator('#findBar output')).to_have_text('1 of 60')
        expect(body.locator('.offstage .findHit')).to_have_count(0)
        for w in (320,390,600,768,820,1024,1440):
            page.set_viewport_size({'width':w,'height':750})
            assert page.evaluate("""() => {
                const scroller = document.querySelector('#scroll')
                return document.body.scrollWidth <= innerWidth && scroller.clientHeight > 200 &&
                    scroller.scrollWidth <= scroller.clientWidth
            }"""), w
        assert not requests and not errors, (requests, errors)
        print(engine.name,'standalone offline workflows passed',flush=True)
        return data


if __name__ == '__main__':
    check_files()
    with sync_playwright() as pw:
        backup = offline(pw.chromium,1440)
        offline(pw.webkit,820,backup)
