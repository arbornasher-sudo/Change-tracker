"""Run through npm run export so the editor is rebuilt first."""
import json
import posixpath
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent
out = root / 'exports'
out.mkdir(exist_ok=True)

# Only package project inputs. A working folder can also contain private documents.
files = [
    'README.md', 'AGENTS.md', 'PROGRESS.md', 'verify_export.py', 'vercel.json', '.github/workflows/verify.yml', '.superdesign/design-system.md', '.gitignore',
    'CHANGELOG.md', 'docs/RELEASE.md', 'docs/decisions/INDEX.md', 'docs/decisions/ADR-0001-save-notes-in-indexeddb.md', 'docs/decisions/ADR-0002-send-notes-to-ai-with-the-users-key.md',
    'docs/decisions/ADR-0003-send-recent-changes-to-ai.md', 'docs/decisions/ADR-0005-send-dictation-to-openai.md',
    'docs/decisions/ADR-0007-store-patient-images-separately.md',
    'package.json', 'package-lock.json', 'requirements-dev.txt', 'build.js', 'export.py',
    'page.html', 'editor.css', 'editor.js', 'appearance.js', 'annotations.js', 'timed-edits.js',
    'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'make_icons.py',
    'rounds-paste.js', 'tidy.js', 'add-patients.js', 'compare.js', 'compare-view.js', 'condensed.js', 'condensed-view.js', 'export-options.js', 'export-view.js', 'handoff.js', 'formatted.js', 'formatted-files.js', 'formatted-view.js', 'ai-notes.js', 'ai-agent.js', 'ai-service.js', 'ai-view.js', 'ai-review.js', 'ai-text-review.js', 'audio-store.js', 'audio-notes.js', 'audio-view.js', 'patient-images.js', 'image-store.js', 'image-file.js', 'images-view.js', 'skills.js', 'skills-view.js', 'rounding.js', 'duplicates.js', 'patient-list.js', 'workspace.js', 'storage.js', 'backup.js', 'find.js', 'snippets.js', 'samples.js', 'test_editor.py', 'index.html',
    'tests/node/helpers.js', 'tests/node/ai-agent.test.js', 'tests/node/backup.test.js', 'tests/node/compare.test.js', 'tests/node/duplicates.test.js',
    'tests/node/patient-images.test.js', 'tests/node/rounding.test.js', 'tests/node/rounds-paste.test.js', 'tests/node/skills.test.js', 'tests/node/storage-text.test.js', 'tests/node/tidy.test.js', 'tests/node/workspace.test.js',
]
# A source file missing from the list would leave the package unable to build or test.
imported = {posixpath.normpath(posixpath.join(posixpath.dirname(source), name)) for source in files if source.endswith('.js')
            for name in re.findall(r"from '((?:\.\.?/)+[\w-]+\.js)'", (root / source).read_text(encoding='utf-8'))}
if missing := sorted(imported - set(files)):
    raise SystemExit('Add these to the file list in export.py: ' + ', '.join(missing))
contents = {name: (root / name).read_bytes() for name in files}
licenses = {}
for path, package in json.loads(contents['package-lock.json'])['packages'].items():
    if path and not package.get('dev'):
        license_file = next((root / path).glob('LICENSE*'))
        text = license_file.read_text(encoding='utf-8').strip()
        licenses.setdefault(text, []).append(path.removeprefix('node_modules/')+' '+package['version'])
notices = '\n\n'.join('\n'.join(names)+'\n\n'+text for text,names in licenses.items())
contents['THIRD_PARTY_NOTICES.txt'] = notices.encode()

standalone = out / 'Folio.html'
standalone.write_bytes(contents['index.html'] + b'\n<!-- Third-party notices\n' +
                       notices.replace('-->', '-- >').encode() + b'\n-->\n')
archive = out / 'Folio-source.zip'
with ZipFile(archive, 'w') as bundle:
    for name, data in contents.items():
        bundle.writestr(ZipInfo('Folio/'+name), data, compress_type=ZIP_DEFLATED)
print('Created',standalone,'and',archive)
