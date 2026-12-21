"""Public site checks with a small, optional state cache between runs."""
import concurrent.futures
import datetime as dt
import http.client
import json
import os
import ssl
import sys
import time
from pathlib import Path
from urllib.parse import urljoin, urlsplit

HOST = 'sabnockworks.com'
ROOT = 'https://' + HOST + '/'
STATE = Path(os.environ.get('RUNNER_TEMP', Path(__file__).parent)) / 'sabnock-status.json'
TLS = ssl.create_default_context()
PAGES = [
    '', 'games/emerald-hollows/', 'games/velvet-cruise/', 'games/routes-of-africa/',
    'games/war-of-the-wizards/', 'games/war-of-the-wizards/demo/',
    'games/war-of-the-wizards/play/', 'games/more-projects/',
    'games/more-projects/emerald-hollows/', 'games/more-projects/velvet-cruise/',
    'stories/', 'articles/', 'tabletop/', 'audio/', 'audio/winter-hymns/',
    'audio/winter-hymns/de/', 'audio/a-dark-night/', 'audio/eine-dunkle-nacht/',
]
FILES = [
    'downloads/a-dark-night-en.pdf', 'downloads/eine-dunkle-nacht-de.pdf',
    'downloads/mythic-spears-i-the-pelian-ash.pdf',
    'audio/winter-hymns/winter-hymns-en.zip', 'audio/winter-hymns/winter-hymns-de.zip',
]
for name in ['a-dark-night', 'eine-dunkle-nacht']:
    FILES.extend([f'audio/{name}/{name}.mp3?v=2', f'audio/{name}/{name}-chapters.zip?v=2'])
TARGETS = {ROOT + path: 'page' for path in PAGES}
TARGETS.update({ROOT + path: 'file' for path in FILES})
TARGETS.update({url: 'redirect' for url in [
    'http://' + HOST + '/', 'http://www.' + HOST + '/', 'https://www.' + HOST + '/']})


def expiry(host):
    conn = http.client.HTTPSConnection(host, timeout=12, context=TLS)
    try:
        conn.connect()
        return ssl.cert_time_to_seconds(conn.sock.getpeercert()['notAfter'])
    finally:
        conn.close()


def probe(url, kind):
    u = urlsplit(url)
    conn = (http.client.HTTPSConnection(u.hostname, timeout=15, context=TLS)
            if u.scheme == 'https' else http.client.HTTPConnection(u.hostname, timeout=15))
    try:
        headers = {'User-Agent': 'SabnockWorks-Availability/1.0', 'Cache-Control': 'no-cache'}
        if kind == 'file':
            headers['Range'] = 'bytes=0-127'
        conn.request('GET', u.path + ('?' + u.query if u.query else ''), headers=headers)
        res = conn.getresponse()
        status = f'HTTP {res.status}'
        if kind == 'redirect':
            dest = urljoin(url, res.getheader('Location') or '')
            if res.status not in (301, 302, 307, 308) or dest != ROOT:
                raise ValueError(f'{status}, Weiterleitung auf {ROOT} erwartet')
        elif kind == 'page':
            if res.status != 200:
                raise ValueError(status)
            html = res.read(131072).lower()
            if b'<title' not in html or b'<body' not in html or b'<html' not in html:
                raise ValueError(status + ' ohne erwartetes HTML')
        else:
            if res.status not in (200, 206):
                raise ValueError(status)
            data = res.read(128)
            ext = u.path.rsplit('.', 1)[-1]
            valid = {'pdf': data.startswith(b'%PDF-'), 'zip': data.startswith(b'PK\x03\x04'),
                     'mp3': data.startswith(b'ID3') or (len(data)>1 and data[0]==255 and data[1]&224==224)}
            if len(data) != 128 or not valid[ext]:
                raise ValueError(status + ' unerwarteter Dateianfang ' + ext)
        return status
    finally:
        conn.close()


def threshold(seconds):
    return next((d for d in (7, 14, 30) if seconds <= d*86400), None)


def changes(old, new):
    return {'new': {k:v for k,v in new.items() if old.get(k) != v},
            'resolved': [k for k in old if k not in new]}


def publish(report, previous):
    lines = [f"## Sabnock Works · {report['targets']} Prüfungen", report['checked'], '']
    if not report['issues']:
        lines.append('Alle Prüfungen erfolgreich.')
    for key, title in [('new','Neue oder geänderte Warnungen'), ('issues','Aktive Warnungen'),
                       ('resolved','Entwarnung'), ('renewed','Zertifikat verlängert'),
                       ('certs','Zertifikatsablauf (UTC)')]:
        values = report[key]
        if not values:
            continue
        lines.extend(['', '### ' + title])
        for item in sorted(values):
            detail = values[item] if isinstance(values, dict) else ''
            lines.append('    ' + ' '.join(f'{item} {detail}'.split()))
    if 'GITHUB_STEP_SUMMARY' in os.environ:
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf8') as out:
            print(*lines, sep='\n', file=out)
    state = {'certs': {**previous.get('certs', {}), **report['certs']}, 'issues': report['issues']}
    if state != previous:
        tmp = STATE.with_suffix('.tmp')
        tmp.write_text(json.dumps(state), encoding='utf8')
        tmp.replace(STATE)
        if 'GITHUB_OUTPUT' in os.environ:
            with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf8') as out:
                print('changed=true', file=out)
    if 'RUNNER_TEMP' in os.environ:
        (STATE.parent / 'site-report.json').write_text(json.dumps(report), encoding='utf8')
    print(json.dumps(report,indent=2))


def run():
    old = json.loads(STATE.read_text('utf8')) if STATE.exists() else {}
    jobs = {url: (probe, url, kind) for url,kind in TARGETS.items()}
    for host in [HOST, 'www.'+HOST]:
        jobs['TLS '+host] = (expiry, host)
    results, issues = {}, {}
    pending = jobs
    for attempt in range(2):
        if attempt:
            time.sleep(20)
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            futures = {pool.submit(fn,*args):k for k,(fn,*args) in pending.items()}
            pending = {}
            for f,k in futures.items():
                try:
                    results[k] = f.result()
                except Exception as exc:
                    if attempt:
                        issues[k] = str(exc) or type(exc).__name__
                    pending[k] = jobs[k]
        if not pending:
            break
    now = time.time()
    certs = {}
    for k,end in results.items():
        if k.startswith('TLS '):
            certs[k] = dt.datetime.fromtimestamp(end,dt.timezone.utc).isoformat()
            level = threshold(end-now)
            if level:
                issues[k] = f'Ablauf in höchstens {level} Tagen ({certs[k]})'
    renewed = {k:v for k,v in certs.items() if k in old.get('certs',{}) and v > old['certs'][k]}
    report = dict(checked=dt.datetime.now().astimezone().isoformat(), targets=len(jobs),
                  certs=certs, issues=issues, renewed=renewed, **changes(old.get('issues',{}),issues))
    publish(report, old)
    return int(bool(issues))


if __name__ == '__main__':
    sys.exit(run())
