"""Write offline.json: every file the site needs, for "Save the site for offline use".
Usage (from the repo root): python -I tools/offline.py"""
import json, os
skip_dirs = {'.git', 'tools', '.claude', 'tests', '.github', 'p'}
files = ['./']
for root, dirs, names in os.walk('.'):
    dirs[:] = [d for d in dirs if d not in skip_dirs]
    for n in names:
        p = os.path.relpath(os.path.join(root, n), '.').replace(os.sep, '/')
        if p.endswith(('.zip', '.py', '.txt', 'README.md', '.gitignore', 'offline.json', 'sitemap.xml', 'googled4e169fa7c16afa6.html')) : continue
        files.append(p)
json.dump(sorted(files), open('offline.json', 'w'), indent=0)
print(len(files), 'files')
